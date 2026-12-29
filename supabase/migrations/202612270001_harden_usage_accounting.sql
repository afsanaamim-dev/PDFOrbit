
-- PDFOrbit Migration 006
-- Final usage lifecycle hardening.
-- No time-based reservation expiry.
-- Refunded operation IDs are terminal.
-- Completed usage retains its original reservation timestamp.

-- Reassert registry security.
alter table public.registered_tools enable row level security;

revoke all on table public.registered_tools
  from public, anon, authenticated;

-- Reassert client write restrictions.
drop policy if exists "Users can insert own usage"
  on public.usage_records;

drop policy if exists "Users can insert own history"
  on public.processing_history;

revoke insert, update, delete on table public.usage_records
  from public, anon, authenticated;

revoke insert, update on table public.processing_history
  from public, anon, authenticated;

-- The legacy function bypasses operation_id tracking.
revoke execute on function public.consume_usage(text, integer)
  from public, anon, authenticated, service_role;


-- Reserve usage.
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
  v_now timestamptz := pg_catalog.now();
  v_month_start timestamptz;
  v_normalized_slug text;
  v_limit integer;
  v_used integer;
  v_subscription_status text;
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

  v_normalized_slug := btrim(p_tool_slug);

  if p_units is null or p_units <= 0 or p_units > 100 then
    raise exception 'Invalid usage unit';
  end if;

  if not exists (
    select 1
    from public.registered_tools rt
    where rt.slug = v_normalized_slug
      and rt.is_enabled = true
  ) then
    raise exception 'Unknown or unsupported tool slug';
  end if;

  -- Serialize all usage lifecycle operations for this user.
  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  -- Lock an existing reservation before inspecting its state.
  select ur.status, ur.tool_slug, ur.units
  into v_existing_status, v_existing_tool, v_existing_units
  from public.usage_records ur
  where ur.user_id = v_user_id
    and ur.operation_id = p_operation_id
  for update;

  if found then
    if v_existing_tool <> v_normalized_slug then
      raise exception 'Operation ID is already associated with another tool';
    end if;

    if v_existing_units <> p_units then
      raise exception 'Operation ID units do not match existing reservation';
    end if;

    if v_existing_status = 'pending' then
      return jsonb_build_object(
        'allowed', true,
        'operation_id', p_operation_id,
        'existing', true,
        'status', 'pending'
      );
    end if;

    if v_existing_status = 'completed' then
      return jsonb_build_object(
        'allowed', true,
        'operation_id', p_operation_id,
        'existing', true,
        'status', 'completed'
      );
    end if;

    if v_existing_status = 'refunded' then
      return jsonb_build_object(
        'allowed', false,
        'operation_id', p_operation_id,
        'existing', true,
        'reason', 'operation_refunded'
      );
    end if;

    raise exception 'Operation ID has an invalid lifecycle state';
  end if;

  v_month_start := pg_catalog.date_trunc('month', v_now);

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
  into v_subscription_status,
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

  if v_subscription_status is null
     or v_subscription_status not in ('active', 'trialing')
     or v_plan_slug is null
     or v_plan_slug = 'free'
     or (
       v_current_period_end is not null
       and v_current_period_end < v_now
     ) then
    v_limit := v_default_limit;
  elsif v_limit is null then
    v_limit_is_unlimited := true;
  end if;

  -- Every pending reservation counts, regardless of age.
  -- Completed operations count in their reservation month.
  select coalesce(sum(ur.units), 0)
  into v_used
  from public.usage_records ur
  where ur.user_id = v_user_id
    and (
      ur.status = 'pending'
      or (
        ur.status = 'completed'
        and ur.recorded_at >= v_month_start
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
    v_normalized_slug,
    p_units,
    v_now,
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


-- Complete a reservation.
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
  v_now timestamptz := pg_catalog.now();
  v_normalized_slug text;
  v_canonical_name text;
  v_existing_status text;
  v_existing_tool text;
  v_safe_file_name text;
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

  if p_tool_name is null
     or char_length(btrim(p_tool_name)) = 0
     or char_length(p_tool_name) > 120 then
    raise exception 'Invalid tool name';
  end if;

  v_normalized_slug := btrim(p_tool_slug);

  select rt.canonical_name
  into v_canonical_name
  from public.registered_tools rt
  where rt.slug = v_normalized_slug
    and rt.is_enabled = true;

  if v_canonical_name is null then
    raise exception 'Unknown or unsupported tool slug';
  end if;

  if btrim(p_tool_name) <> v_canonical_name then
    raise exception 'Tool metadata does not match the registered tool';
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
  for update;

  if not found then
    return false;
  end if;

  if v_existing_tool <> v_normalized_slug then
    raise exception 'Tool slug does not match usage reservation';
  end if;

  if v_existing_status = 'refunded' then
    return false;
  end if;

  if v_existing_status = 'pending' then
    update public.usage_records
    set status = 'completed'
    where user_id = v_user_id
      and operation_id = p_operation_id
      and tool_slug = v_normalized_slug
      and status = 'pending';

    if not found then
      return false;
    end if;
  elsif v_existing_status <> 'completed' then
    return false;
  end if;

  -- Do not change recorded_at. The usage belongs to
  -- the month in which its reservation was created.
  v_safe_file_name := left(nullif(btrim(p_file_name), ''), 255);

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
    v_normalized_slug,
    v_canonical_name,
    v_safe_file_name,
    'completed',
    v_now,
    p_operation_id
  )
  on conflict (user_id, operation_id)
    where operation_id is not null
  do update set
    tool_slug = excluded.tool_slug,
    tool_name = excluded.tool_name,
    original_filename = excluded.original_filename,
    status = 'completed',
    processed_at = v_now;

  return true;
end;
$$;


-- Refund a pending reservation.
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
  v_now timestamptz := pg_catalog.now();
  v_normalized_slug text;
  v_canonical_name text;
  v_safe_file_name text;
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

  if p_tool_name is null
     or char_length(btrim(p_tool_name)) = 0
     or char_length(p_tool_name) > 120 then
    raise exception 'Invalid tool name';
  end if;

  v_normalized_slug := btrim(p_tool_slug);

  select rt.canonical_name
  into v_canonical_name
  from public.registered_tools rt
  where rt.slug = v_normalized_slug
    and rt.is_enabled = true;

  if v_canonical_name is null then
    raise exception 'Unknown or unsupported tool slug';
  end if;

  if btrim(p_tool_name) <> v_canonical_name then
    raise exception 'Tool metadata does not match the registered tool';
  end if;

  perform 1
  from auth.users u
  where u.id = v_user_id
  for update;

  update public.usage_records
  set status = 'refunded'
  where user_id = v_user_id
    and operation_id = p_operation_id
    and tool_slug = v_normalized_slug
    and status = 'pending';

  if not found then
    return false;
  end if;

  v_safe_file_name := left(nullif(btrim(p_file_name), ''), 255);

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
    v_normalized_slug,
    v_canonical_name,
    v_safe_file_name,
    'failed',
    v_now,
    p_operation_id
  )
  on conflict (user_id, operation_id)
    where operation_id is not null
  do update set
    tool_slug = excluded.tool_slug,
    tool_name = excluded.tool_name,
    original_filename = excluded.original_filename,
    status = 'failed',
    processed_at = v_now;

  return true;
end;
$$;


-- Function ownership.
alter function public.reserve_usage(uuid, text, integer)
  owner to postgres;

alter function public.complete_usage(uuid, text, text, text)
  owner to postgres;

alter function public.refund_usage(uuid, text, text, text)
  owner to postgres;


-- Function permissions.
revoke execute on function public.reserve_usage(uuid, text, integer)
  from public, anon, authenticated;

grant execute on function public.reserve_usage(uuid, text, integer)
  to authenticated;

revoke execute on function public.complete_usage(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.complete_usage(uuid, text, text, text)
  to authenticated;

revoke execute on function public.refund_usage(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.refund_usage(uuid, text, text, text)
  to authenticated;
