import { Pool } from 'pg';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

let pool: Pool | undefined;

function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ''
  ).trim();
}

export function isDatabaseConfigured(): boolean {
  return getDatabaseUrl().length > 0;
}

export function getDb(): Pool {
  const connectionString = getDatabaseUrl();
  if (!connectionString) {
    throw new Error('DATABASE_URL / POSTGRES_URL not configured');
  }
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

export interface DeviceAuthResult {
  authorized: boolean;
  deviceId: string | null;
}

async function resolveDeviceId(candidate: string): Promise<string> {
  // Newer Supabase deployments use UUID primary keys and keep the firmware's
  // human-readable ID (for example "esp32-01") in devices.device_code.
  // Older Neon deployments may use the readable ID directly as the primary key.
  if (isDatabaseConfigured()) {
    try {
      const client = getDb();
      const direct = await client.query<{ id: string }>(
        'SELECT id::text AS id FROM public.devices WHERE id::text = $1 LIMIT 1',
        [candidate]
      );
      if (direct.rows[0]?.id) return direct.rows[0].id;
    } catch {
      // Keep compatibility with reduced/legacy database schemas.
    }

    try {
      const client = getDb();
      const byCode = await client.query<{ id: string }>(
        'SELECT id::text AS id FROM public.devices WHERE device_code = $1 LIMIT 1',
        [candidate]
      );
      if (byCode.rows[0]?.id) return byCode.rows[0].id;
    } catch {
      // device_code is optional on older deployments.
    }
  }
  return candidate;
}

export async function authenticateDeviceRequest(req: NextRequest, requestedDeviceId?: string): Promise<DeviceAuthResult> {
  const supplied = req.headers.get('x-device-key') || '';
  if (!supplied) {
    return { authorized: false, deviceId: null };
  }

  // 1. Check shared DEVICE_API_KEY. Resolve readable firmware IDs to the
  // database primary key when this deployment uses UUID-backed devices.
  const secret = process.env.DEVICE_API_KEY || '';
  if (secret.length >= 32 && supplied.length === secret.length) {
    const a = Buffer.from(supplied);
    const b = Buffer.from(secret);
    if (timingSafeEqual(a, b)) {
      const candidate = requestedDeviceId || process.env.DEVICE_ID || 'esp32-01';
      const resolved = await resolveDeviceId(candidate);
      return { authorized: true, deviceId: resolved };
    }
  }

  // 2. Check per-device SHA-256 key hash in Supabase/PostgreSQL devices table
  if (isDatabaseConfigured()) {
    try {
      const keyHash = createHash('sha256').update(supplied).digest('hex');
      const client = getDb();
      const res = await client.query<{ id: string }>(
        'SELECT id::text AS id FROM public.devices WHERE device_key_hash = $1 LIMIT 1',
        [keyHash]
      );
      if (res.rows[0]?.id) {
        return { authorized: true, deviceId: res.rows[0].id };
      }
    } catch {
      // Table or column may not exist in simplified Neon setups; fall through cleanly
    }
  }

  return { authorized: false, deviceId: null };
}

export async function querySafe<T extends Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[] | null> {
  try {
    const client = getDb();
    const res = await client.query<T>(sql, params);
    return res.rows;
  } catch {
    return null;
  }
}

let upgradeTablesPromise: Promise<void> | null = null;

export async function ensureUpgradeTables(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!upgradeTablesPromise) {
    upgradeTablesPromise = (async () => {
      const client = getDb();
      await client.query(`
        create table if not exists public.alert_acknowledgements (
          id bigint generated always as identity primary key,
          event_id text not null,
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
      `);
    })().catch((err) => {
      upgradeTablesPromise = null;
      console.warn('ensureUpgradeTables skipped or failed:', err instanceof Error ? err.message : err);
    });
  }
  await upgradeTablesPromise;
}
