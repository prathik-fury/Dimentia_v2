import { NextRequest, NextResponse } from 'next/server';
import { authenticateDeviceRequest, getDb, isDatabaseConfigured, querySafe } from '@/lib/db';
import { authorizeCaregiverRequest } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateEventPayload } from './validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (message: string, status: number, extraHeaders?: Record<string, string>) =>
  NextResponse.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } }
  );

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`events:get:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return fail('Rate limit exceeded', 429, { 'Retry-After': String(rl.retryAfterSeconds) });
  }

  const auth = await authorizeCaregiverRequest(req);
  if (!auth.authorized) {
    return fail('Authentication required', 401);
  }

  if (!isDatabaseConfigured()) {
    return fail('Database not configured', 503);
  }

  try {
    const client = getDb();
    const devicesSql = auth.caregiverId
      ? 'SELECT id::text AS id, name, patient_name, created_at FROM devices WHERE caregiver_id = $1::uuid ORDER BY created_at ASC'
      : 'SELECT id::text AS id, name, patient_name, created_at FROM devices ORDER BY created_at ASC';
    const devicesParams = auth.caregiverId ? [auth.caregiverId] : [];

    const eventsSql = auth.caregiverId
      ? `SELECT e.id, e.device_id::text AS device_id, e.event_type, e.confidence, e.detail, e.created_at
         FROM events e
         JOIN devices d ON d.id::text = e.device_id::text
         WHERE d.caregiver_id = $1::uuid
         ORDER BY e.created_at DESC LIMIT 300`
      : 'SELECT id, device_id::text AS device_id, event_type, confidence, detail, created_at FROM events ORDER BY created_at DESC LIMIT 300';

    const [devicesRes, eventsRes] = await Promise.all([
      client.query(devicesSql, devicesParams),
      client.query(eventsSql, devicesParams),
    ]);

    const [acknowledgements, gameSessions, deviceHealth, settingsRows] = await Promise.all([
      querySafe(
        'SELECT id, event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at FROM alert_acknowledgements ORDER BY created_at DESC LIMIT 300'
      ),
      querySafe(
        'SELECT id::text AS id, device_id::text AS device_id, session_id, game_type, duration_seconds, moves, correct_answers, incorrect_attempts, highest_level, avg_response_ms, score, completion_status, played_at, created_at FROM game_sessions ORDER BY played_at DESC LIMIT 200'
      ),
      querySafe(
        'SELECT device_id::text AS device_id, last_heartbeat_at, firmware_version, wifi_rssi, uptime_seconds, mpu6050_status, mpu6050_checked_at, inmp441_status, inmp441_checked_at, oled_status, oled_checked_at, updated_at FROM device_health'
      ),
      querySafe(
        'SELECT shouting_confidence_threshold, screaming_confidence_threshold, fall_confidence_threshold, heartbeat_timeout_seconds, browser_notifications_enabled FROM caregiver_settings LIMIT 1'
      ),
    ]);

    return NextResponse.json(
      {
        devices: devicesRes.rows,
        events: eventsRes.rows,
        acknowledgements: acknowledgements ?? [],
        gameSessions: gameSessions ?? [],
        deviceHealth: deviceHealth ?? [],
        settings: settingsRows?.[0] ?? null,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('GET /api/events failed', error);
    return fail('Database unavailable', 503);
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`events:post:${ip}`, 180, 60_000);
  if (!rl.allowed) {
    return fail('Rate limit exceeded', 429, { 'Retry-After': String(rl.retryAfterSeconds) });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  const event = validateEventPayload(raw);
  if (!event) {
    return fail('Invalid event payload', 400);
  }

  const deviceAuth = await authenticateDeviceRequest(req, event.device_id);
  if (!deviceAuth.authorized || !deviceAuth.deviceId) {
    return fail('Unauthorized device', 401);
  }

  if (!isDatabaseConfigured()) {
    return fail('Database not configured', 503);
  }

  try {
    const client = getDb();
    const deviceId = deviceAuth.deviceId;
    const isHeartbeat = event.event_type === 'device_heartbeat';

    // Always update device_health heartbeat timestamp when any event or heartbeat arrives
    await querySafe(
      `INSERT INTO device_health (device_id, last_heartbeat_at, firmware_version, wifi_rssi, uptime_seconds, updated_at)
       VALUES ($1, now(), $2, $3, $4, now())
       ON CONFLICT (device_id) DO UPDATE SET
         last_heartbeat_at = now(),
         firmware_version = COALESCE(EXCLUDED.firmware_version, device_health.firmware_version),
         wifi_rssi = COALESCE(EXCLUDED.wifi_rssi, device_health.wifi_rssi),
         uptime_seconds = COALESCE(EXCLUDED.uptime_seconds, device_health.uptime_seconds),
         updated_at = now()`,
      [deviceId, event.firmware_version ?? null, event.wifi_rssi ?? null, event.uptime_seconds ?? null]
    );

    // Avoid flooding the events table with repeated device_online heartbeats if one was recorded in the last 60s
    let insertedId: string | number | null = null;
    let shouldInsertEvent = true;

    if (event.event_type === 'device_online' || isHeartbeat) {
      const recentCheck = await querySafe<{ id: number }>(
        `SELECT id FROM events
         WHERE device_id::text = $1 AND event_type IN ('device_online', 'device_heartbeat')
           AND created_at > now() - interval '60 seconds'
         LIMIT 1`,
        [deviceId]
      );
      if (recentCheck && recentCheck.length > 0 && isHeartbeat) {
        shouldInsertEvent = false;
      }
    }

    if (shouldInsertEvent) {
      const insertRes = await client.query<{ id: number }>(
        'INSERT INTO events(device_id, event_type, confidence, detail) VALUES($1, $2, $3, $4) RETURNING id',
        [deviceId, event.event_type, event.confidence, event.detail]
      );
      insertedId = insertRes.rows[0]?.id ?? null;
    }

    return NextResponse.json(
      { ok: true, id: insertedId, device_id: deviceId, heartbeat_recorded: true },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('POST /api/events failed', error);
    return fail('Could not save event', 503);
  }
}
