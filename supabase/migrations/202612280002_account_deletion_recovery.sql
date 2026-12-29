alter table public.user_profiles
  add column if not exists account_deletion_previous_status text,
  add column if not exists account_deletion_recovery_required boolean
    not null default false;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'user_profiles_account_deletion_recovery_check'
      and conrelid = 'public.user_profiles'::regclass
  ) then
    alter table public.user_profiles
      add constraint user_profiles_account_deletion_recovery_check
      check (
        (
          account_deletion_recovery_required = false
          and account_deletion_previous_status is null
        )
        or (
          account_deletion_recovery_required = true
          and account_deletion_previous_status is not null
          and account_deletion_previous_status in ('active', 'suspended')
        )
      );
  end if;
end;
$$;

create or replace function public.begin_account_deletion(
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_admin_role_id uuid;
  v_active_admin_count integer;
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  select r.id
  into v_admin_role_id
  from public.roles r
  where r.name = 'admin'
  for update;

  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'You can only delete your own account'
      using errcode = '42501';
  end if;

  select id, account_status, account_deletion_recovery_required
  into v_profile
  from public.user_profiles
  where id = p_user_id
  for update;

  if v_profile.id is null then
    raise exception 'Account profile was not found';
  end if;

  if v_profile.account_status not in ('active', 'suspended')
     or v_profile.account_deletion_recovery_required then
    raise exception 'Account deletion is already pending or unavailable';
  end if;

  if v_admin_role_id is not null then
    select count(*)
    into v_active_admin_count
    from public.user_roles ur
    join public.user_profiles up
      on up.id = ur.user_id
    where ur.role_id = v_admin_role_id
      and up.account_status = 'active';

    if v_profile.account_status = 'active'
       and exists (
         select 1
         from public.user_roles ur
         where ur.user_id = p_user_id
           and ur.role_id = v_admin_role_id
       )
       and v_active_admin_count <= 1 then
      raise exception 'Cannot delete the last active administrator'
        using errcode = '42501';
    end if;
  end if;

  update public.user_profiles
  set account_deletion_previous_status = v_profile.account_status,
      account_deletion_recovery_required = true,
      account_status = 'deleted',
      updated_at = pg_catalog.now()
  where id = p_user_id;

  return jsonb_build_object(
    'marked_deleted', true,
    'previous_status', v_profile.account_status
  );
end;
$$;

alter function public.begin_account_deletion(uuid) owner to postgres;

revoke execute on function public.begin_account_deletion(uuid)
  from public, anon, authenticated;
grant execute on function public.begin_account_deletion(uuid)
  to authenticated;

create or replace function public.recover_failed_account_deletion(
  p_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_owner boolean;
  v_caller_status text;
  v_previous_status text;
  v_target_status text;
  v_admin_role_id uuid;
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  select r.id
  into v_admin_role_id
  from public.roles r
  where r.name = 'admin'
  for update;

  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_is_owner := auth.uid() = p_user_id;

  perform u.id
  from auth.users u
  where u.id = p_user_id
  for key share;

  if not found then
    raise exception 'Auth account no longer exists; account was not restored'
      using errcode = '42501';
  end if;

  if not v_is_owner then
    select up.account_status
    into v_caller_status
    from public.user_profiles up
    where up.id = auth.uid()
    for update;

    if v_caller_status is distinct from 'active'
       or not public.has_role('admin') then
      raise exception 'Administrator access required'
        using errcode = '42501';
    end if;
  end if;

  select up.account_deletion_previous_status, up.account_status
  into v_previous_status, v_target_status
  from public.user_profiles up
  where up.id = p_user_id
    and up.account_status = 'deleted'
    and up.account_deletion_recovery_required = true
  for update;

  if v_target_status is null
     or v_previous_status is null
     or v_previous_status not in ('active', 'suspended') then
    raise exception 'No recoverable account deletion was found';
  end if;

  update public.user_profiles
  set account_status = v_previous_status,
      account_deletion_previous_status = null,
      account_deletion_recovery_required = false,
      updated_at = pg_catalog.now()
  where id = p_user_id
    and account_status = 'deleted'
    and account_deletion_recovery_required = true;

  if not found then
    raise exception 'Account recovery state changed; account was not restored';
  end if;

  insert into public.audit_logs(
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata
  )
  values (
    auth.uid(),
    case
      when v_is_owner then 'account_deletion_restored_by_owner'
      else 'account_deletion_recovered'
    end,
    'user',
    p_user_id::text,
    pg_catalog.jsonb_build_object('restored_status', v_previous_status)
  );

  return pg_catalog.jsonb_build_object(
    'restored', true,
    'status', v_previous_status
  );
end;
$$;

alter function public.recover_failed_account_deletion(uuid) owner to postgres;

revoke execute on function public.recover_failed_account_deletion(uuid)
  from public, anon, authenticated;
grant execute on function public.recover_failed_account_deletion(uuid)
  to authenticated;
