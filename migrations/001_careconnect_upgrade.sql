-- Migration 001: CareConnect v2 Backward-Compatible Upgrade
-- Safe to run on an existing CareConnect v1 PostgreSQL / Supabase database.
-- Preserves all existing devices and events rows without altering existing UUID/TEXT device_id types.

-- 1. Extend devices with optional device_code if missing
alter table if exists public.devices
  add column if not exists device_code text;

-- 2. Extend events with optional metadata jsonb column
alter table if exists public.events
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- 3. Safely update events.event_type check constraint to support fall detection, heartbeats, and game lifecycle
do $$
declare
  constraint_name text;
begin
  select c.conname into constraint_name
  from pg_constraint c
  join pg_class t on c.conrelid = t.oid
  join pg_namespace n on t.relnamespace = n.oid
  where n.nspname = 'public'
    and t.relname = 'events'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) like '%event_type%';

  if constraint_name is not null then
    execute format('alter table public.events drop constraint %I', constraint_name);
  end if;

  alter table public.events
    add constraint events_event_type_check check (
      event_type in (
        'normal_speech',
        'background_noise',
        'shouting',
        'screaming',
        'movement',
        'emergency',
        'device_online',
        'device_offline',
        'fall_detected',
        'fall_cancelled',
        'device_heartbeat',
        'game_started',
        'game_completed'
      )
    );
exception
  when undefined_table then
    null;
end $$;

create index if not exists events_type_created_idx on public.events(event_type, created_at desc);

-- 4. Create alert_acknowledgements, game_sessions, device_health, and caregiver_settings
-- Note: Uses text-compatible device_id reference when existing Neon tables use text IDs,
-- or run supabase-schema.sql directly on Supabase UUID deployments.
create table if not exists public.alert_acknowledgements (
  id bigint generated always as identity primary key,
  event_id bigint not null,
  device_id text not null,
  status text not null check (status in ('acknowledged', 'false_alarm', 'resolved')),
  caregiver_label text not null default 'Caregiver',
  note text not null default '',
  response_time_seconds integer check (response_time_seconds is null or response_time_seconds >= 0),
  created_at timestamptz not null default now()
);

create index if not exists alert_acks_event_idx on public.alert_acknowledgements(event_id, created_at desc);

create table if not exists public.game_sessions (
  id text primary key default gen_random_uuid()::text,
  device_id text not null,
  session_id text not null unique,
  game_type text not null check (game_type in ('memory_match', 'sequence_memory')),
  duration_seconds integer not null check (duration_seconds >= 0 and duration_seconds <= 86400),
  moves integer check (moves is null or moves >= 0),
  correct_answers integer check (correct_answers is null or correct_answers >= 0),
  incorrect_attempts integer check (incorrect_attempts is null or incorrect_attempts >= 0),
  highest_level integer check (highest_level is null or highest_level >= 0),
  avg_response_ms integer check (avg_response_ms is null or avg_response_ms >= 0),
  score integer,
  completion_status text not null check (completion_status in ('completed', 'abandoned', 'in_progress')),
  played_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists game_sessions_device_played_idx on public.game_sessions(device_id, played_at desc);

create table if not exists public.device_health (
  device_id text primary key,
  last_heartbeat_at timestamptz,
  firmware_version text,
  wifi_rssi integer,
  uptime_seconds integer check (uptime_seconds is null or uptime_seconds >= 0),
  mpu6050_status text not null default 'not_reported' check (mpu6050_status in ('connected', 'disconnected', 'not_reported', 'error')),
  mpu6050_checked_at timestamptz,
  inmp441_status text not null default 'not_reported' check (inmp441_status in ('connected', 'disconnected', 'not_reported', 'error')),
  inmp441_checked_at timestamptz,
  oled_status text not null default 'not_reported' check (oled_status in ('connected', 'disconnected', 'not_reported', 'error')),
  oled_checked_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.caregiver_settings (
  id text primary key default 'default',
  shouting_confidence_threshold double precision not null default 0.70,
  screaming_confidence_threshold double precision not null default 0.65,
  fall_confidence_threshold double precision not null default 0.75,
  heartbeat_timeout_seconds integer not null default 90,
  browser_notifications_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
