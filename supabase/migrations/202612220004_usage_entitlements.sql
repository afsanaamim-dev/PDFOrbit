
-- PDFOrbit Migration 004
-- Usage lifecycle, idempotency and quota protection.

alter table public.usage_records
  add column if not exists operation_id uuid,
  add column if not exists status text;

update public.usage_records
set status = 'completed'
where status is null;

alter table public.usage_records
  alter column status set default 'completed',
  alter column status set not null;

do $$
begin
  if not exists (
    select 1
    from pg_catalog.pg_constraint
    where conname = 'usage_records_status_check'
      and conrelid = 'public.usage_records'::regclass
  ) then
    alter table public.usage_records
      add constraint usage_records_status_check
      check (status in ('pending', 'completed', 'refunded'));
  end if;
end;
$$;

create unique index if not exists usage_records_user_operation_uidx
  on public.usage_records(user_id, operation_id)
  where operation_id is not null;

alter table public.processing_history
  add column if not exists operation_id uuid;

create unique index if not exists processing_history_user_operation_uidx
  on public.processing_history(user_id, operation_id)
  where operation_id is not null;


-- Legacy usage function.
-- Kept for compatibility, but execution is revoked from client roles.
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
  v_limit_is_unlimited boolean := false;
  v_current_period_end timestamptz;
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

  if p_units is null or p_units <= 0 or p_units > 100 then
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
         sp.monthly_limit,
         s.current_period_end
  into v_status,
       v_plan_slug,
       v_limit,
       v_current_period_end
  from public.subscriptions s
  left join public.subscription_plans sp
    on sp.id = s.plan_id
   and sp.is_active = true
  where s.user_id = v_user_id
  order by s.updated_at desc, s.created_at desc, s.id desc
  limit 1;

  if v_status is null
     or v_status not in ('active', 'trialing')
     or v_plan_slug is null
     or v_plan_slug = 'free'
     or (
       v_current_period_end is not null
       and v_current_period_end < pg_catalog.now()
     ) then
    v_limit := v_default_limit;
  elsif v_limit is null then
    v_limit_is_unlimited := true;
  end if;

  select coalesce(sum(ur.units), 0)
  into v_used
  from public.usage_records ur
  where ur.user_id = v_user_id
    and (
      ur.status = 'pending'
      or (
        ur.status = 'completed'
        and ur.recorded_at >= pg_catalog.date_trunc(
          'month',
          pg_catalog.now()
        )
      )
    );

  if not v_limit_is_unlimited
     and v_used + p_units > v_limit then
    return false;
  end if;

  insert into public.usage_records(
    user_id,
    tool_slug,
    units,
    recorded_at,
    status
  )
  values (
    v_user_id,
    btrim(p_tool_slug),
    p_units,
    pg_catalog.now(),
    'completed'
  );

  return true;
end;
$$;


-- Reserve usage with idempotency and quota protection.
create or replace function public.reserve_usage(
  p_operation_id uuid,
  p_tool_slug text,
  p_units integer default 1
)
returns jsonb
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
  v_limit_is_unlimited boolean := false;
  v_current_period_end timestamptz;
  v_existing_status text;
  v_existing_tool text;
  v_existing_units integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_operation_id is null then
    raise exception 'Operation ID is required';
  end if;

  if p_tool_slug is null
     or char_length(btrim(p_tool_slug)) = 0
     or char_length(p_tool_slug) > 100 then
    raise exception 'Invalid tool slug';
  end if;

  if p_units is null or p_units <= 0 or p_units > 100 then
    raise exception 'Invalid usage unit';
  end if;

  -- Serialize usage operations for this user.
  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  select ur.status, ur.tool_slug, ur.units
  into v_existing_status, v_existing_tool, v_existing_units
  from public.usage_records ur
  where ur.user_id = v_user_id
    and ur.operation_id = p_operation_id
  limit 1;

  if v_existing_status is not null then
    if v_existing_tool <> btrim(p_tool_slug)
       or v_existing_units <> p_units then
      raise exception 'Operation ID does not match existing reservation';
    end if;

    if v_existing_status in ('pending', 'completed') then
      return jsonb_build_object(
        'allowed', true,
        'operation_id', p_operation_id,
        'existing', true,
        'status', v_existing_status
      );
    end if;

    -- Refunded operation IDs are terminal and cannot be reused.
    if v_existing_status = 'refunded' then
      return jsonb_build_object(
        'allowed', false,
        'operation_id', p_operation_id,
        'existing', true,
        'reason', 'operation_refunded'
      );
    end if;
  end if;

  select coalesce(sp.monthly_limit, 50)
  into v_default_limit
  from public.subscription_plans sp
  where sp.slug = 'free'
    and sp.is_active = true
  limit 1;

  v_default_limit := coalesce(v_default_limit, 50);

  select s.status,
         sp.slug,
         sp.monthly_limit,
         s.current_period_end
  into v_status,
       v_plan_slug,
       v_limit,
       v_current_period_end
  from public.subscriptions s
  left join public.subscription_plans sp
    on sp.id = s.plan_id
   and sp.is_active = true
  where s.user_id = v_user_id
  order by s.updated_at desc, s.created_at desc, s.id desc
  limit 1;

  if v_status is null
     or v_status not in ('active', 'trialing')
     or v_plan_slug is null
     or v_plan_slug = 'free'
     or (
       v_current_period_end is not null
       and v_current_period_end < pg_catalog.now()
     ) then
    v_limit := v_default_limit;
  elsif v_limit is null then
    v_limit_is_unlimited := true;
  end if;

  -- All pending reservations count, regardless of age.
  -- Completed usage counts in its reservation month.
  select coalesce(sum(ur.units), 0)
  into v_used
  from public.usage_records ur
  where ur.user_id = v_user_id
    and (
      ur.status = 'pending'
      or (
        ur.status = 'completed'
        and ur.recorded_at >= pg_catalog.date_trunc(
          'month',
          pg_catalog.now()
        )
      )
    );

  if not v_limit_is_unlimited
     and v_used + p_units > v_limit then
    return jsonb_build_object(
      'allowed', false,
      'operation_id', p_operation_id,
      'limit', v_limit,
      'used', v_used
    );
  end if;

  insert into public.usage_records(
    user_id,
    tool_slug,
    units,
    recorded_at,
    status,
    operation_id
  )
  values (
    v_user_id,
    btrim(p_tool_slug),
    p_units,
    pg_catalog.now(),
    'pending',
    p_operation_id
  );

  return jsonb_build_object(
    'allowed', true,
    'operation_id', p_operation_id,
    'existing', false,
    'limit',
      case when v_limit_is_unlimited then null else v_limit end,
    'used', v_used
  );
end;
$$;


-- Complete a reserved operation.
create or replace function public.complete_usage(
  p_operation_id uuid,
  p_tool_slug text,
  p_tool_name text,
  p_file_name text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_status text;
  v_existing_tool text;
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_operation_id is null then
    raise exception 'Operation ID is required';
  end if;

  if p_tool_slug is null
     or char_length(btrim(p_tool_slug)) = 0
     or char_length(p_tool_slug) > 100
     or p_tool_name is null
     or char_length(btrim(p_tool_name)) = 0 then
    raise exception 'Invalid tool information';
  end if;

  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  select ur.status, ur.tool_slug
  into v_existing_status, v_existing_tool
  from public.usage_records ur
  where ur.user_id = v_user_id
    and ur.operation_id = p_operation_id
  limit 1;

  if v_existing_status is null
     or v_existing_tool <> btrim(p_tool_slug) then
    return false;
  end if;

  if v_existing_status = 'refunded' then
    return false;
  end if;

  if v_existing_status = 'pending' then
    update public.usage_records
    set status = 'completed'
    where user_id = v_user_id
      and operation_id = p_operation_id
      and tool_slug = btrim(p_tool_slug)
      and status = 'pending';

    if not found then
      return false;
    end if;
  elsif v_existing_status <> 'completed' then
    return false;
  end if;

  -- recorded_at is intentionally preserved:
  -- usage is charged to the reservation month.

  insert into public.processing_history(
    user_id,
    tool_slug,
    tool_name,
    original_filename,
    status,
    processed_at,
    operation_id
  )
  values (
    v_user_id,
    btrim(p_tool_slug),
    btrim(p_tool_name),
    left(nullif(btrim(p_file_name), ''), 255),
    'completed',
    pg_catalog.now(),
    p_operation_id
  )
  on conflict (user_id, operation_id)
    where operation_id is not null
  do update set
    tool_slug = excluded.tool_slug,
    tool_name = excluded.tool_name,
    original_filename = excluded.original_filename,
    status = 'completed',
    processed_at = pg_catalog.now();

  return true;
end;
$$;


-- Refund a pending operation.
create or replace function public.refund_usage(
  p_operation_id uuid,
  p_tool_slug text,
  p_tool_name text,
  p_file_name text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if p_operation_id is null then
    raise exception 'Operation ID is required';
  end if;

  if p_tool_slug is null
     or char_length(btrim(p_tool_slug)) = 0
     or char_length(p_tool_slug) > 100
     or p_tool_name is null
     or char_length(btrim(p_tool_name)) = 0 then
    raise exception 'Invalid tool information';
  end if;

  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  update public.usage_records
  set status = 'refunded'
  where user_id = v_user_id
    and operation_id = p_operation_id
    and tool_slug = btrim(p_tool_slug)
    and status = 'pending';

  if not found then
    return false;
  end if;

  insert into public.processing_history(
    user_id,
    tool_slug,
    tool_name,
    original_filename,
    status,
    processed_at,
    operation_id
  )
  values (
    v_user_id,
    btrim(p_tool_slug),
    btrim(p_tool_name),
    left(nullif(btrim(p_file_name), ''), 255),
    'failed',
    pg_catalog.now(),
    p_operation_id
  )
  on conflict (user_id, operation_id)
    where operation_id is not null
  do update set
    tool_slug = excluded.tool_slug,
    tool_name = excluded.tool_name,
    original_filename = excluded.original_filename,
    status = 'failed',
    processed_at = pg_catalog.now();

  return true;
end;
$$;


-- Function ownership.
alter function public.consume_usage(text, integer)
  owner to postgres;

alter function public.reserve_usage(uuid, text, integer)
  owner to postgres;

alter function public.complete_usage(uuid, text, text, text)
  owner to postgres;

alter function public.refund_usage(uuid, text, text, text)
  owner to postgres;


-- Function permissions.
-- Legacy consume_usage is not executable by client roles.
revoke execute on function public.consume_usage(text, integer)
  from public, anon, authenticated;

revoke execute on function public.reserve_usage(uuid, text, integer)
  from public, anon;

grant execute on function public.reserve_usage(uuid, text, integer)
  to authenticated;

revoke execute on function public.complete_usage(uuid, text, text, text)
  from public, anon;

grant execute on function public.complete_usage(uuid, text, text, text)
  to authenticated;

revoke execute on function public.refund_usage(uuid, text, text, text)
  from public, anon;

grant execute on function public.refund_usage(uuid, text, text, text)
  to authenticated;
