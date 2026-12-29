create table if not exists public.api_rate_limits (
  id bigint generated always as identity primary key,
  bucket text not null,
  key text not null,
  window_started timestamptz not null,
  request_count integer not null default 0,
  expires_at timestamptz not null,
  unique (bucket, key)
);

create index if not exists api_rate_limits_expires_idx
  on public.api_rate_limits(expires_at);

alter table public.api_rate_limits enable row level security;

revoke all on table public.api_rate_limits
  from public, anon, authenticated;

revoke insert, update, delete
  on table public.audit_logs
  from public, anon, authenticated;

create or replace function public.check_api_rate_limit(
  p_bucket text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_window_started timestamptz;
  v_request_count integer;
  v_expires_at timestamptz;
  v_retry_after integer;
begin
  if p_bucket is null
     or char_length(btrim(p_bucket)) = 0
     or char_length(p_bucket) > 100
     or p_key is null
     or char_length(btrim(p_key)) = 0
     or char_length(p_key) > 200
     or p_limit is null
     or p_limit <= 0
     or p_limit > 1000
     or p_window_seconds is null
     or p_window_seconds < 1
     or p_window_seconds > 86400 then
    raise exception 'Invalid rate-limit parameters';
  end if;

  insert into public.api_rate_limits(
    bucket,
    key,
    window_started,
    request_count,
    expires_at
  )
  values (
    btrim(p_bucket),
    btrim(p_key),
    v_now,
    1,
    v_now + (p_window_seconds * interval '1 second')
  )
  on conflict (bucket, key) do update
  set window_started = case
        when public.api_rate_limits.expires_at <= v_now
          then v_now
        else public.api_rate_limits.window_started
      end,
      request_count = case
        when public.api_rate_limits.expires_at <= v_now
          then 1
        else public.api_rate_limits.request_count + 1
      end,
      expires_at = case
        when public.api_rate_limits.expires_at <= v_now
          then v_now + (p_window_seconds * interval '1 second')
        else public.api_rate_limits.expires_at
      end
  returning request_count, expires_at
  into v_request_count, v_expires_at;

  v_retry_after := greatest(
    1,
    ceil(extract(epoch from (v_expires_at - v_now)))::integer
  );

  return jsonb_build_object(
    'allowed', v_request_count <= p_limit,
    'retry_after', v_retry_after
  );
end;
$$;

alter function public.check_api_rate_limit(text, text, integer, integer)
  owner to postgres;

revoke execute on function public.check_api_rate_limit(text, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_api_rate_limit(text, text, integer, integer)
  to service_role;

create or replace function public.set_user_profiles_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

alter function public.set_user_profiles_updated_at() owner to postgres;
revoke execute on function public.set_user_profiles_updated_at()
  from public, anon, authenticated;

drop trigger if exists set_user_profiles_updated_at
  on public.user_profiles;

create trigger set_user_profiles_updated_at
before update on public.user_profiles
for each row execute function public.set_user_profiles_updated_at();
