import { NextRequest, NextResponse } from 'next/server';
import { authenticateDeviceRequest, getDb, isDatabaseConfigured } from '@/lib/db';
import { authorizeCaregiverRequest } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateDeviceHealthPayload } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: NextRequest) {
  const auth = await authorizeCaregiverRequest(req);
  if (!auth.authorized) return fail('Authentication required', 401);
  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  try {
    const client = getDb();
    const res = await client.query(
      'SELECT device_id::text AS device_id, last_heartbeat_at, firmware_version, wifi_rssi, uptime_seconds, mpu6050_status, mpu6050_checked_at, inmp441_status, inmp441_checked_at, oled_status, oled_checked_at, updated_at FROM device_health'
    );
    return NextResponse.json({ deviceHealth: res.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('GET /api/device-health failed', error);
    return fail('Could not load device health', 503);
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`health:post:${ip}`, 180, 60_000);
  if (!rl.allowed) return fail('Rate limit exceeded', 429);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  const health = validateDeviceHealthPayload(raw);
  if (!health) return fail('Invalid device health payload', 400);

  const deviceAuth = await authenticateDeviceRequest(req, health.device_id);
  if (!deviceAuth.authorized || !deviceAuth.deviceId) {
    return fail('Unauthorized device', 401);
  }

  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  try {
    const client = getDb();
    await client.query(
      `INSERT INTO device_health (
        device_id, last_heartbeat_at, firmware_version, wifi_rssi, uptime_seconds,
        mpu6050_status, mpu6050_checked_at,
        inmp441_status, inmp441_checked_at,
        oled_status, oled_checked_at, updated_at
      ) VALUES (
        $1, now(), $2, $3, $4,
        COALESCE($5, 'not_reported'), CASE WHEN $5 IS NOT NULL THEN now() ELSE NULL END,
        COALESCE($6, 'not_reported'), CASE WHEN $6 IS NOT NULL THEN now() ELSE NULL END,
        COALESCE($7, 'not_reported'), CASE WHEN $7 IS NOT NULL THEN now() ELSE NULL END,
        now()
      )
      ON CONFLICT (device_id) DO UPDATE SET
        last_heartbeat_at = now(),
        firmware_version = COALESCE(EXCLUDED.firmware_version, device_health.firmware_version),
        wifi_rssi = COALESCE(EXCLUDED.wifi_rssi, device_health.wifi_rssi),
        uptime_seconds = COALESCE(EXCLUDED.uptime_seconds, device_health.uptime_seconds),
        mpu6050_status = COALESCE($5, device_health.mpu6050_status),
        mpu6050_checked_at = CASE WHEN $5 IS NOT NULL THEN now() ELSE device_health.mpu6050_checked_at END,
        inmp441_status = COALESCE($6, device_health.inmp441_status),
        inmp441_checked_at = CASE WHEN $6 IS NOT NULL THEN now() ELSE device_health.inmp441_checked_at END,
        oled_status = COALESCE($7, device_health.oled_status),
        oled_checked_at = CASE WHEN $7 IS NOT NULL THEN now() ELSE device_health.oled_checked_at END,
        updated_at = now()`,
      [
        deviceAuth.deviceId,
        health.firmware_version ?? null,
        health.wifi_rssi ?? null,
        health.uptime_seconds ?? null,
        health.mpu6050_status ?? null,
        health.inmp441_status ?? null,
        health.oled_status ?? null,
      ]
    );

    return NextResponse.json({ ok: true, device_id: deviceAuth.deviceId }, { status: 201 });
  } catch (error) {
    console.error('POST /api/device-health failed', error);
    return fail('Could not update device health', 503);
  }
}
