-- ZUME HWID Key System
-- Initial schema. Apply with: supabase db push
-- All application tables are protected by RLS. Server-side code uses the
-- service-role key; browser clients never receive it.

create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_type where typname = 'key_status') then
    create type key_status as enum ('pending', 'active', 'expired', 'revoked');
  end if;
  if not exists (select 1 from pg_type where typname = 'device_status') then
    create type device_status as enum ('active', 'banned', 'revoked');
  end if;
  if not exists (select 1 from pg_type where typname = 'application_status') then
    create type application_status as enum ('active', 'inactive');
  end if;
  if not exists (select 1 from pg_type where typname = 'checkpoint_status') then
    create type checkpoint_status as enum ('active', 'disabled');
  end if;
  if not exists (select 1 from pg_type where typname = 'checkpoint_type') then
    create type checkpoint_type as enum ('info', 'confirm', 'wait', 'custom');
  end if;
  if not exists (select 1 from pg_type where typname = 'session_status') then
    create type session_status as enum ('pending', 'completed', 'expired', 'cancelled');
  end if;
  if not exists (select 1 from pg_type where typname = 'api_client_status') then
    create type api_client_status as enum ('active', 'revoked', 'expired');
  end if;
  if not exists (select 1 from pg_type where typname = 'admin_role') then
    create type admin_role as enum ('owner', 'admin', 'moderator');
  end if;
end $$;

create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role admin_role not null check (role in ('owner', 'admin', 'moderator')),
  granted_by uuid references auth.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  status application_status not null default 'active',
  key_expiration_hours integer not null default 24 check (key_expiration_hours > 0),
  checkpoint_required boolean not null default true,
  checkpoint_ids uuid[] not null default '{}',
  platform_support jsonb not null default '["android","ios"]'::jsonb,
  device_limit integer not null default 0 check (device_limit >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists api_clients (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  client_id text not null unique,
  secret_hash text not null unique,
  secret_prefix text,
  permissions text[] not null default array['read','write'],
  rate_limit_per_minute integer not null default 120 check (rate_limit_per_minute > 0),
  status api_client_status not null default 'active',
  expires_at timestamptz,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists devices (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null unique,
  hwid_hash text not null,
  platform text not null check (platform in ('android', 'ios', 'web')),
  app_id uuid not null references applications(id) on delete cascade,
  status device_status not null default 'active',
  device_token_hash text not null unique,
  last_verified_at timestamptz,
  last_ip text,
  user_agent text,
  client_version text,
  banned_at timestamptz,
  banned_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists keys (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references applications(id) on delete cascade,
  device_id uuid references devices(id) on delete set null,
  key_hash text not null unique,
  key_ciphertext text not null,
  key_length integer not null check (key_length between 8 and 64),
  key_format jsonb not null default '{"length":16,"groupSize":4,"separator":"-","prefix":"","suffix":"","uppercase":true}'::jsonb,
  status key_status not null default 'pending',
  expiration_hours integer not null check (expiration_hours > 0),
  activated_at timestamptz,
  expires_at timestamptz,
  revoked_at timestamptz,
  deleted_at timestamptz,
  last_verified_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  extended_at timestamptz
);

alter table devices add column if not exists key_id uuid references keys(id) on delete set null;

create table if not exists key_history (
  id uuid primary key default gen_random_uuid(),
  key_id uuid not null references keys(id) on delete cascade,
  device_id uuid references devices(id) on delete set null,
  event text not null,
  success boolean not null default true,
  actor_user_id uuid references auth.users(id) on delete set null,
  ip_address text,
  user_agent text,
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists checkpoints (
  id uuid primary key default gen_random_uuid(),
  app_id uuid references applications(id) on delete cascade,
  name text not null,
  description text,
  position integer not null default 0,
  required boolean not null default true,
  checkpoint_type checkpoint_type not null default 'confirm',
  config jsonb not null default '{}'::jsonb,
  status checkpoint_status not null default 'active',
  redirect_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists checkpoint_sessions (
  id uuid primary key default gen_random_uuid(),
  session_token_hash text not null unique,
  app_id uuid not null references applications(id) on delete cascade,
  device_id uuid not null references devices(id) on delete cascade,
  status session_status not null default 'pending',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  last_activity_at timestamptz not null default now(),
  attempts integer not null default 0,
  ip_address text,
  user_agent text,
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists checkpoint_completions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references checkpoint_sessions(id) on delete cascade,
  checkpoint_id uuid not null references checkpoints(id) on delete cascade,
  completion_token_hash text not null,
  completed_at timestamptz not null default now(),
  verified_at timestamptz not null default now(),
  request_id text,
  metadata jsonb not null default '{}'::jsonb,
  unique (session_id, checkpoint_id)
);

create table if not exists authentication_logs (
  id uuid primary key default gen_random_uuid(),
  app_id uuid references applications(id) on delete set null,
  device_id uuid references devices(id) on delete set null,
  key_id uuid references keys(id) on delete set null,
  event text not null,
  success boolean not null,
  failure_reason text,
  ip_address text,
  user_agent text,
  request_id text,
  created_at timestamptz not null default now()
);

create table if not exists admin_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address text,
  user_agent text,
  request_id text,
  created_at timestamptz not null default now()
);

create table if not exists api_usage (
  id uuid primary key default gen_random_uuid(),
  api_client_id uuid references api_clients(id) on delete set null,
  method text not null,
  path text not null,
  status_code integer not null,
  latency_ms integer,
  ip_address text,
  request_id text,
  created_at timestamptz not null default now()
);

create table if not exists webhooks (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  url text not null,
  secret text,
  events text[] not null default array['key.activated','key.revoked'],
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists webhook_events (
  id uuid primary key default gen_random_uuid(),
  api_client_id uuid references api_clients(id) on delete set null,
  event_type text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','delivered','failed')),
  attempts integer not null default 0,
  next_retry_at timestamptz,
  delivered_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

-- Indexes used by the API and by operational dashboards.
create index if not exists devices_hwid_hash_idx on devices (hwid_hash);
create index if not exists devices_app_status_idx on devices (app_id, status, created_at desc);
create index if not exists devices_platform_idx on devices (platform, created_at desc);
create index if not exists keys_app_status_idx on keys (app_id, status, created_at desc);
create index if not exists keys_device_idx on keys (device_id, created_at desc);
create index if not exists keys_expiry_idx on keys (expires_at) where status = 'active';
create index if not exists key_history_key_idx on key_history (key_id, created_at desc);
create index if not exists key_history_device_idx on key_history (device_id, created_at desc);
create index if not exists checkpoints_app_position_idx on checkpoints (app_id, position) where status = 'active';
create index if not exists checkpoint_sessions_device_idx on checkpoint_sessions (device_id, created_at desc);
create index if not exists checkpoint_sessions_expiry_idx on checkpoint_sessions (expires_at) where status = 'pending';
create index if not exists checkpoint_completions_session_idx on checkpoint_completions (session_id, completed_at);
create index if not exists authentication_logs_app_created_idx on authentication_logs (app_id, created_at desc);
create index if not exists authentication_logs_device_idx on authentication_logs (device_id, created_at desc);
create index if not exists authentication_logs_event_idx on authentication_logs (event, success, created_at desc);
create index if not exists admin_logs_actor_idx on admin_logs (actor_user_id, created_at desc);
create index if not exists admin_logs_action_idx on admin_logs (action, created_at desc);
create index if not exists api_usage_client_idx on api_usage (api_client_id, created_at desc);
create index if not exists api_usage_created_idx on api_usage (created_at desc);
create index if not exists webhook_events_status_idx on webhook_events (status, next_retry_at);
create index if not exists webhooks_app_idx on webhooks (application_id, active);

-- Keep updated_at current on administrative writes.
create or replace function set_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists profiles_set_updated_at on profiles;
create trigger profiles_set_updated_at before update on profiles for each row execute function set_updated_at();
drop trigger if exists applications_set_updated_at on applications;
create trigger applications_set_updated_at before update on applications for each row execute function set_updated_at();
drop trigger if exists devices_set_updated_at on devices;
create trigger devices_set_updated_at before update on devices for each row execute function set_updated_at();
drop trigger if exists keys_set_updated_at on keys;
create trigger keys_set_updated_at before update on keys for each row execute function set_updated_at();
drop trigger if exists checkpoints_set_updated_at on checkpoints;
create trigger checkpoints_set_updated_at before update on checkpoints for each row execute function set_updated_at();
drop trigger if exists webhooks_set_updated_at on webhooks;
create trigger webhooks_set_updated_at before update on webhooks for each row execute function set_updated_at();

-- RLS: only the authenticated user can read their own profile. All sensitive
-- tables have no client policies; the service role is used exclusively by
-- server-side API routes and dashboard queries.
alter table profiles enable row level security;
create policy "profiles_select_own" on profiles
  for select to authenticated using (id = auth.uid());

alter table admin_roles enable row level security;
alter table applications enable row level security;
alter table api_clients enable row level security;
alter table devices enable row level security;
alter table keys enable row level security;
alter table key_history enable row level security;
alter table checkpoints enable row level security;
alter table checkpoint_sessions enable row level security;
alter table checkpoint_completions enable row level security;
alter table authentication_logs enable row level security;
alter table admin_logs enable row level security;
alter table api_usage enable row level security;
alter table webhooks enable row level security;
alter table webhook_events enable row level security;

-- Helpers for local bootstrap. Run after signing up a user in Supabase Auth:
-- insert into admin_roles (user_id, role) values ('<auth-user-id>', 'owner');
