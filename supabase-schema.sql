-- CareConnect Complete PostgreSQL / Supabase Schema
-- Compatible with Supabase Auth + Row Level Security and standalone PostgreSQL (Neon / RDS).
-- Run in Supabase SQL Editor after enabling Email OTP / Magic Link authentication.

create extension if not exists pgcrypto;

-- 1. Patients (optional normalized patient directory; devices.patient_name remains preserved)
create table if not exists public.patients (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid references auth.users(id) on delete cascade,
  display_name text not null,
  identifier_code text not null,
  care_notes text not null default '',
  created_at timestamptz not null default now()
);

-- 2. Devices (preserved from v1 + optional patient_id & firmware metadata)
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid not null references auth.users(id) on delete cascade,
  patient_id uuid references public.patients(id) on delete set null,
  name text not null default 'ESP32 Wearable',
  patient_name text not null,
  device_code text unique,
  device_key_hash text not null unique check (length(device_key_hash) = 64),
  created_at timestamptz not null default now()
);

-- 3. Events (preserved from v1 + extended for fall detection, heartbeats, and game lifecycle)
create table if not exists public.events (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.devices(id) on delete cascade,
  event_type text not null check (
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
  ),
  confidence double precision check (confidence is null or (confidence >= 0 and confidence <= 1)),
  detail text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists events_device_created_idx on public.events(device_id, created_at desc);
create index if not exists events_type_created_idx on public.events(event_type, created_at desc);

-- 4. Alert Acknowledgements & Caregiver Action Audit Log (never deletes historical alerts)
create table if not exists public.alert_acknowledgements (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  device_id uuid not null references public.devices(id) on delete cascade,
  status text not null check (status in ('acknowledged', 'false_alarm', 'resolved')),
  caregiver_id uuid references auth.users(id) on delete set null,
  caregiver_label text not null default 'Caregiver',
  note text not null default '',
  response_time_seconds integer check (response_time_seconds is null or response_time_seconds >= 0),
  created_at timestamptz not null default now()
);

create index if not exists alert_acks_event_idx on public.alert_acknowledgements(event_id, created_at desc);
create index if not exists alert_acks_device_idx on public.alert_acknowledgements(device_id, created_at desc);

-- 5. Game Sessions (Memory Match & Sequence Memory telemetry from ESP32)
create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.devices(id) on delete cascade,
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
create index if not exists game_sessions_type_idx on public.game_sessions(game_type, played_at desc);

-- 6. Device Health & Hardware Subsystem Telemetry (separated from event timeline)
create table if not exists public.device_health (
  device_id uuid primary key references public.devices(id) on delete cascade,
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

-- 7. Caregiver Alert Thresholds & Notification Preferences
create table if not exists public.caregiver_settings (
  id uuid primary key default gen_random_uuid(),
  caregiver_id uuid unique references auth.users(id) on delete cascade,
  shouting_confidence_threshold double precision not null default 0.70 check (shouting_confidence_threshold >= 0 and shouting_confidence_threshold <= 1),
  screaming_confidence_threshold double precision not null default 0.65 check (screaming_confidence_threshold >= 0 and screaming_confidence_threshold <= 1),
  fall_confidence_threshold double precision not null default 0.75 check (fall_confidence_threshold >= 0 and fall_confidence_threshold <= 1),
  heartbeat_timeout_seconds integer not null default 90 check (heartbeat_timeout_seconds >= 15 and heartbeat_timeout_seconds <= 3600),
  browser_notifications_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Enable Row Level Security across all tables
alter table public.patients enable row level security;
alter table public.devices enable row level security;
alter table public.events enable row level security;
alter table public.alert_acknowledgements enable row level security;
alter table public.game_sessions enable row level security;
alter table public.device_health enable row level security;
alter table public.caregiver_settings enable row level security;

-- Authenticated caregivers may only read/manage their own patients, devices, and telemetry.
create policy "Caregivers read own patients" on public.patients
  for select to authenticated using (caregiver_id = auth.uid());

create policy "Caregivers read own devices" on public.devices
  for select to authenticated using (caregiver_id = auth.uid());

create policy "Caregivers read own events" on public.events
  for select to authenticated using (
    exists (
      select 1 from public.devices d
      where d.id = events.device_id and d.caregiver_id = auth.uid()
    )
  );

create policy "Caregivers read own acknowledgements" on public.alert_acknowledgements
  for select to authenticated using (
    exists (
      select 1 from public.devices d
      where d.id = alert_acknowledgements.device_id and d.caregiver_id = auth.uid()
    )
  );

create policy "Caregivers insert own acknowledgements" on public.alert_acknowledgements
  for insert to authenticated with check (
    caregiver_id = auth.uid() and
    exists (
      select 1 from public.devices d
      where d.id = alert_acknowledgements.device_id and d.caregiver_id = auth.uid()
    )
  );

create policy "Caregivers read own game sessions" on public.game_sessions
  for select to authenticated using (
    exists (
      select 1 from public.devices d
      where d.id = game_sessions.device_id and d.caregiver_id = auth.uid()
    )
  );

create policy "Caregivers read own device health" on public.device_health
  for select to authenticated using (
    exists (
      select 1 from public.devices d
      where d.id = device_health.device_id and d.caregiver_id = auth.uid()
    )
  );

create policy "Caregivers manage own settings" on public.caregiver_settings
  for all to authenticated using (caregiver_id = auth.uid()) with check (caregiver_id = auth.uid());
