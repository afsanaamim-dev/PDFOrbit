create extension if not exists pgcrypto;

create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  account_status text not null default 'active' check (account_status in ('active', 'suspended', 'deleted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.roles(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table if not exists public.role_permissions (
  role_id uuid not null references public.roles(id) on delete cascade,
  permission_id uuid not null references public.permissions(id) on delete cascade,
  primary key (role_id, permission_id)
);

create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  price_monthly integer not null default 0,
  currency text not null default 'USD',
  monthly_limit integer,
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_id uuid references public.subscription_plans(id),
  status text not null default 'free' check (status in ('free', 'active', 'trialing', 'past_due', 'cancelled')),
  provider text,
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool_slug text not null,
  units integer not null default 1,
  recorded_at timestamptz not null default now()
);

create table if not exists public.processing_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool_slug text not null,
  tool_name text not null,
  original_filename text,
  status text not null check (status in ('completed', 'failed')),
  processed_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'reviewed', 'resolved')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null default 'general' check (category in ('bug', 'feature', 'general')),
  subject text not null,
  message text not null,
  status text not null default 'new' check (status in ('new', 'reviewed', 'resolved')),
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.system_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists usage_records_user_recorded_idx on public.usage_records(user_id, recorded_at desc);
create index if not exists processing_history_user_processed_idx on public.processing_history(user_id, processed_at desc);
create index if not exists contact_messages_status_submitted_idx on public.contact_messages(status, submitted_at desc);
create index if not exists feedback_status_submitted_idx on public.feedback(status, submitted_at desc);
create index if not exists audit_logs_created_idx on public.audit_logs(created_at desc);

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.user_profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.usage_records enable row level security;
alter table public.processing_history enable row level security;
alter table public.contact_messages enable row level security;
alter table public.feedback enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_settings enable row level security;

create or replace function public.has_role(role_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.name = role_name
  );
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare regular_role uuid;
begin
  insert into public.user_profiles(id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', null))
  on conflict (id) do update set full_name = excluded.full_name;

  select id into regular_role from public.roles where name = 'user';
  if regular_role is not null then
    insert into public.user_roles(user_id, role_id)
    values (new.id, regular_role)
    on conflict do nothing;
  end if;

  insert into public.subscriptions(user_id, status)
  values (new.id, 'free')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users for each row execute function public.handle_new_user();

insert into public.roles(name, description) values
  ('user', 'Regular PDFOrbit user'),
  ('premium', 'Premium PDFOrbit subscriber'),
  ('admin', 'PDFOrbit administrator')
on conflict(name) do nothing;

insert into public.permissions(name, description) values
  ('manage_users', 'Manage users and account statuses'),
  ('manage_subscriptions', 'Manage subscription records'),
  ('manage_messages', 'Review contact and feedback messages'),
  ('view_audit_logs', 'View audit logs')
on conflict(name) do nothing;

insert into public.subscription_plans(name, slug, price_monthly, monthly_limit, features) values
  ('Free', 'free', 0, 50, '["Essential browser-side PDF tools","Basic workspace","Processing history"]'::jsonb),
  ('Premium', 'premium', 0, null, '["Higher usage limits","Advanced batch workflows","Priority workspace features"]'::jsonb)
on conflict(slug) do nothing;

create policy "Users can read own profile" on public.user_profiles for select using (auth.uid() = id);
create policy "Users can update own profile" on public.user_profiles for update using (auth.uid() = id);
create policy "Admins can read profiles" on public.user_profiles for select using (public.has_role('admin'));
create policy "Admins can update profiles" on public.user_profiles for update using (public.has_role('admin'));

create policy "Users can read own roles" on public.user_roles for select using (auth.uid() = user_id);
create policy "Admins can manage roles" on public.user_roles for all using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Plans are public" on public.subscription_plans for select using (is_active);
create policy "Users can read own subscription" on public.subscriptions for select using (auth.uid() = user_id);
create policy "Admins can manage subscriptions" on public.subscriptions for all using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Users can read own usage" on public.usage_records for select using (auth.uid() = user_id);
create policy "Users can insert own usage" on public.usage_records for insert with check (auth.uid() = user_id);

create policy "Users manage own history" on public.processing_history for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Anyone can submit contact" on public.contact_messages for insert with check (true);
create policy "Admins manage contact" on public.contact_messages for all using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Users submit feedback" on public.feedback for insert with check (auth.uid() = user_id);
create policy "Users read own feedback" on public.feedback for select using (auth.uid() = user_id);
create policy "Admins manage feedback" on public.feedback for all using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "Admins read audit" on public.audit_logs for select using (public.has_role('admin'));
create policy "Admins insert audit" on public.audit_logs for insert with check (public.has_role('admin'));
create policy "Plans and settings are public" on public.system_settings for select using (true);
