-- Forward-only hardening for concurrent administrator role and account mutations.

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

  select id, account_status
  into v_profile
  from public.user_profiles
  where id = p_user_id
  for update;

  if v_profile.id is null then
    raise exception 'Account profile was not found';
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
  set account_status = 'deleted',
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

create or replace function public.assign_role(
  p_user_id uuid,
  p_role_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_id uuid;
  v_target_status text;
  v_caller_status text;
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  perform r.id
  from public.roles r
  where r.name = 'admin'
  for update;

  select up.account_status
  into v_caller_status
  from public.user_profiles up
  where up.id = auth.uid();

  if auth.uid() is null
     or v_caller_status is distinct from 'active'
     or not public.has_role('admin') then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  select up.account_status
  into v_target_status
  from public.user_profiles up
  where up.id = p_user_id
  for update;

  if v_target_status is null then
    raise exception 'Target account was not found';
  end if;

  if p_role_name not in ('user', 'premium', 'admin') then
    raise exception 'Invalid role';
  end if;

  if p_user_id = auth.uid()
     and p_role_name in ('premium', 'admin') then
    raise exception 'Users cannot assign elevated roles to themselves'
      using errcode = '42501';
  end if;

  select r.id
  into v_role_id
  from public.roles r
  where r.name = p_role_name;

  if v_role_id is null then
    raise exception 'Role not found';
  end if;

  if p_role_name in ('premium', 'admin')
     and v_target_status <> 'active' then
    raise exception 'Elevated roles require an active account'
      using errcode = '42501';
  end if;

  insert into public.user_roles(user_id, role_id)
  values (p_user_id, v_role_id)
  on conflict do nothing;
end;
$$;

alter function public.assign_role(uuid, text) owner to postgres;

revoke execute on function public.assign_role(uuid, text)
  from public, anon, authenticated;
grant execute on function public.assign_role(uuid, text)
  to authenticated;

create or replace function public.revoke_role(
  p_user_id uuid,
  p_role_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role_id uuid;
  v_active_admin_count integer;
  v_caller_status text;
  v_target_status text;
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  perform r.id
  from public.roles r
  where r.name = 'admin'
  for update;

  select up.account_status
  into v_caller_status
  from public.user_profiles up
  where up.id = auth.uid();

  if auth.uid() is null
     or v_caller_status is distinct from 'active'
     or not public.has_role('admin') then
    raise exception 'Administrator access required'
      using errcode = '42501';
  end if;

  select up.account_status
  into v_target_status
  from public.user_profiles up
  where up.id = p_user_id
  for update;

  if v_target_status is null then
    raise exception 'Target account was not found';
  end if;

  if p_role_name not in ('user', 'premium', 'admin') then
    raise exception 'Invalid role';
  end if;

  if p_user_id = auth.uid()
     and p_role_name in ('premium', 'admin') then
    raise exception 'Users cannot revoke elevated roles from themselves'
      using errcode = '42501';
  end if;

  select r.id
  into v_role_id
  from public.roles r
  where r.name = p_role_name;

  if v_role_id is null then
    raise exception 'Role not found';
  end if;

  if p_role_name = 'admin' then
    select count(*)
    into v_active_admin_count
    from public.user_roles ur
    join public.user_profiles up
      on up.id = ur.user_id
    where ur.role_id = v_role_id
      and up.account_status = 'active';

    if v_active_admin_count <= 1
       and exists (
         select 1
         from public.user_roles ur
         join public.user_profiles up
           on up.id = ur.user_id
         where ur.user_id = p_user_id
           and ur.role_id = v_role_id
           and up.account_status = 'active'
       ) then
      raise exception 'Cannot remove the last active admin'
        using errcode = '42501';
    end if;
  end if;

  delete from public.user_roles
  where user_id = p_user_id
    and role_id = v_role_id;
end;
$$;

alter function public.revoke_role(uuid, text) owner to postgres;

revoke execute on function public.revoke_role(uuid, text)
  from public, anon, authenticated;
grant execute on function public.revoke_role(uuid, text)
  to authenticated;
