create or replace function public.has_role(role_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid()
      and r.name = role_name
  );
$$;

create or replace function public.has_permission(permission_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid()
      and p.name = permission_name
  );
$$;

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
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  if not public.has_role('admin') then
    raise exception 'Administrator access required'
      using errcode = '42501';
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

  if p_role_name = 'admin' then
    perform r.id
    from public.roles r
    where r.name = 'admin'
    for update;
  end if;

  insert into public.user_roles(user_id, role_id)
  values (p_user_id, v_role_id)
  on conflict do nothing;
end;
$$;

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
  v_admin_count integer;
begin
  if p_user_id is null then
    raise exception 'User ID is required'
      using errcode = '22004';
  end if;

  if not public.has_role('admin') then
    raise exception 'Administrator access required'
      using errcode = '42501';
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
    perform r.id
    from public.roles r
    where r.name = 'admin'
    for update;

    select count(*)
    into v_admin_count
    from public.user_roles ur
    where ur.role_id = v_role_id;

    if v_admin_count <= 1
       and exists (
         select 1
         from public.user_roles ur
         where ur.user_id = p_user_id
           and ur.role_id = v_role_id
       ) then
      raise exception 'Cannot remove the last admin'
        using errcode = '42501';
    end if;
  end if;

  delete from public.user_roles
  where user_id = p_user_id
    and role_id = v_role_id;
end;
$$;

create or replace function public.consume_usage(
  p_tool_slug text,
  p_units integer default 1
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer;
  v_used integer;
  v_status text;
  v_plan_slug text;
  v_default_limit integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_tool_slug is null
     or char_length(btrim(p_tool_slug)) = 0
     or char_length(p_tool_slug) > 100 then
    raise exception 'Invalid tool slug';
  end if;

  if p_units is null
     or p_units <= 0
     or p_units > 100 then
    raise exception 'Invalid usage unit';
  end if;

  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  select coalesce(sp.monthly_limit, 50)
  into v_default_limit
  from public.subscription_plans sp
  where sp.slug = 'free'
    and sp.is_active = true
  limit 1;

  v_default_limit := coalesce(v_default_limit, 50);

  select s.status,
         sp.slug,
         sp.monthly_limit
  into v_status,
       v_plan_slug,
       v_limit
  from public.subscriptions s
  left join public.subscription_plans sp
    on sp.id = s.plan_id
   and sp.is_active = true
  where s.user_id = v_user_id
  order by s.updated_at desc,
           s.created_at desc,
           s.id desc
  limit 1;

  if v_status is null
     or v_status not in ('free', 'active', 'trialing')
     or v_plan_slug is null
     or v_limit is null then
    v_limit := v_default_limit;
  end if;

  select coalesce(sum(ur.units), 0)
  into v_used
  from public.usage_records ur
  where ur.user_id = v_user_id
    and ur.recorded_at >= pg_catalog.date_trunc('month', pg_catalog.now());

  if v_used + p_units > v_limit then
    return false;
  end if;

  insert into public.usage_records(
    user_id,
    tool_slug,
    units,
    recorded_at
  )
  values (
    v_user_id,
    btrim(p_tool_slug),
    p_units,
    pg_catalog.now()
  );

  return true;
end;
$$;

alter function public.has_role(text) owner to postgres;
alter function public.has_permission(text) owner to postgres;
alter function public.assign_role(uuid, text) owner to postgres;
alter function public.revoke_role(uuid, text) owner to postgres;
alter function public.consume_usage(text, integer) owner to postgres;

revoke execute on function public.has_role(text)
  from public, anon, authenticated;
grant execute on function public.has_role(text)
  to authenticated;

revoke execute on function public.has_permission(text)
  from public, anon, authenticated;
grant execute on function public.has_permission(text)
  to authenticated;

revoke execute on function public.assign_role(uuid, text)
  from public, anon, authenticated;
grant execute on function public.assign_role(uuid, text)
  to authenticated;

revoke execute on function public.revoke_role(uuid, text)
  from public, anon, authenticated;
grant execute on function public.revoke_role(uuid, text)
  to authenticated;

revoke execute on function public.consume_usage(text, integer)
  from public, anon, authenticated;
grant execute on function public.consume_usage(text, integer)
  to authenticated;

do $$
declare
  policy_record record;
begin
  for policy_record in
    select policyname, tablename
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename in (
        'roles',
        'permissions',
        'user_roles',
        'role_permissions',
        'user_profiles',
        'subscription_plans',
        'subscriptions',
        'usage_records',
        'processing_history',
        'contact_messages',
        'feedback',
        'audit_logs',
        'system_settings'
      )
  loop
    execute format(
      'drop policy if exists %I on public.%I',
      policy_record.policyname,
      policy_record.tablename
    );
  end loop;
end;
$$;

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_profiles enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_records enable row level security;
alter table public.processing_history enable row level security;
alter table public.contact_messages enable row level security;
alter table public.feedback enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_settings enable row level security;

revoke all on table
  public.roles,
  public.permissions,
  public.user_roles,
  public.role_permissions,
  public.user_profiles,
  public.subscription_plans,
  public.subscriptions,
  public.usage_records,
  public.processing_history,
  public.contact_messages,
  public.feedback,
  public.audit_logs,
  public.system_settings
from anon, authenticated;

grant select on table public.roles to authenticated;
grant select on table public.user_roles to authenticated;
grant select on table public.permissions to authenticated;
grant select on table public.role_permissions to authenticated;

create policy "Authenticated users can read assigned roles"
on public.roles
for select
to authenticated
using (
  exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.role_id = public.roles.id
  )
  or public.has_role('admin')
);

create policy "Users can read own role assignments"
on public.user_roles
for select
to authenticated
using (auth.uid() = user_id);

create policy "Admins can read role assignments"
on public.user_roles
for select
to authenticated
using (public.has_role('admin'));

create policy "Admins can read permissions"
on public.permissions
for select
to authenticated
using (public.has_role('admin'));

create policy "Admins can read role permissions"
on public.role_permissions
for select
to authenticated
using (public.has_role('admin'));

grant select on table public.user_profiles to authenticated;
grant update(full_name, avatar_url)
on table public.user_profiles
to authenticated;

create policy "Users can read own profile"
on public.user_profiles
for select
to authenticated
using (auth.uid() = id);

create policy "Users can update editable profile columns"
on public.user_profiles
for update
to authenticated
using (auth.uid() = id)
with check (auth.uid() = id);

create policy "Admins can read profiles"
on public.user_profiles
for select
to authenticated
using (public.has_role('admin'));

grant select on table public.subscription_plans
to anon, authenticated;

create policy "Active plans are publicly readable"
on public.subscription_plans
for select
to anon, authenticated
using (is_active = true);

grant select on table public.subscriptions
to authenticated;

create policy "Users can read own subscription"
on public.subscriptions
for select
to authenticated
using (auth.uid() = user_id);

grant select on table public.usage_records
to authenticated;

create policy "Users can read own usage"
on public.usage_records
for select
to authenticated
using (auth.uid() = user_id);

create policy "Admins can read usage"
on public.usage_records
for select
to authenticated
using (public.has_role('admin'));

grant select, insert, delete
on table public.processing_history
to authenticated;

create policy "Users can read own history"
on public.processing_history
for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert own history"
on public.processing_history
for insert
to authenticated
with check (
  auth.uid() = user_id
  and status in ('completed', 'failed')
);

create policy "Users can delete own history"
on public.processing_history
for delete
to authenticated
using (auth.uid() = user_id);

create policy "Admins can read history"
on public.processing_history
for select
to authenticated
using (public.has_role('admin'));

grant insert(name, email, subject, message)
on table public.contact_messages
to anon, authenticated;

grant select, update(status, updated_at)
on table public.contact_messages
to authenticated;

grant delete on table public.contact_messages
to authenticated;

create policy "Guest and authenticated contact submission"
on public.contact_messages
for insert
to anon, authenticated
with check (status = 'new');

create policy "Admins manage contact messages"
on public.contact_messages
for all
to authenticated
using (public.has_role('admin'))
with check (public.has_role('admin'));

grant insert(category, subject, message, status, user_id)
on table public.feedback
to anon, authenticated;

grant select, update(status, updated_at)
on table public.feedback
to authenticated;

grant delete on table public.feedback
to authenticated;

create policy "Guest feedback insert"
on public.feedback
for insert
to anon
with check (
  auth.uid() is null
  and user_id is null
  and status = 'new'
);

create policy "Authenticated feedback insert"
on public.feedback
for insert
to authenticated
with check (
  auth.uid() = user_id
  and status = 'new'
);

create policy "Users can read own feedback"
on public.feedback
for select
to authenticated
using (auth.uid() = user_id);

create policy "Admins manage feedback"
on public.feedback
for all
to authenticated
using (public.has_role('admin'))
with check (public.has_role('admin'));

grant select on table public.audit_logs
to authenticated;

create policy "Admins can read audit logs"
on public.audit_logs
for select
to authenticated
using (public.has_role('admin'));

grant select on table public.system_settings
to authenticated;

create policy "Admins can read system settings"
on public.system_settings
for select
to authenticated
using (public.has_role('admin'));
