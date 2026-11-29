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

export async function authenticateDeviceRequest(req: NextRequest, requestedDeviceId?: string): Promise<DeviceAuthResult> {
  const supplied = req.headers.get('x-device-key') || '';
  if (!supplied) {
    return { authorized: false, deviceId: null };
  }

  // 1. Check shared DEVICE_API_KEY (existing Neon/Vercel single-device integration)
  const secret = process.env.DEVICE_API_KEY || '';
  if (secret.length >= 32 && supplied.length === secret.length) {
    const a = Buffer.from(supplied);
    const b = Buffer.from(secret);
    if (timingSafeEqual(a, b)) {
      const fallbackDeviceId = requestedDeviceId || process.env.DEVICE_ID || 'esp32-01';
      return { authorized: true, deviceId: fallbackDeviceId };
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
