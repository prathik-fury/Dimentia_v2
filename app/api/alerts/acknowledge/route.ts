import { NextRequest, NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/lib/db';
import { authorizeCaregiverRequest } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateAcknowledgePayload } from '@/lib/validation';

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
      'SELECT id, event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at FROM alert_acknowledgements ORDER BY created_at DESC LIMIT 300'
    );
    return NextResponse.json({ acknowledgements: res.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('GET /api/alerts/acknowledge failed', error);
    return fail('Could not load acknowledgements', 503);
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`ack:post:${ip}`, 60, 60_000);
  if (!rl.allowed) return fail('Rate limit exceeded', 429);

  const auth = await authorizeCaregiverRequest(req);
  if (!auth.authorized) return fail('Authentication required', 401);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  const payload = validateAcknowledgePayload(raw);
  if (!payload) return fail('Invalid acknowledgement payload', 400);
  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  try {
    const client = getDb();
    const eventCheck = await client.query<{ created_at: string; device_id: string }>(
      'SELECT created_at, device_id::text AS device_id FROM events WHERE id = $1 LIMIT 1',
      [payload.event_id]
    );
    if (eventCheck.rows.length === 0) {
      return fail('Event not found', 404);
    }

    const eventCreated = new Date(eventCheck.rows[0].created_at).getTime();
    const responseTimeSeconds = Number.isFinite(eventCreated)
      ? Math.max(0, Math.round((Date.now() - eventCreated) / 1000))
      : null;

    const res = await client.query(
      `INSERT INTO alert_acknowledgements (event_id, device_id, status, caregiver_label, note, response_time_seconds)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at`,
      [
        payload.event_id,
        eventCheck.rows[0].device_id,
        payload.status,
        payload.caregiver_label || auth.caregiverLabel,
        payload.note,
        responseTimeSeconds,
      ]
    );

    return NextResponse.json({ ok: true, acknowledgement: res.rows[0] }, { status: 201 });
  } catch (error) {
    console.error('POST /api/alerts/acknowledge failed', error);
    return fail('Could not save acknowledgement', 503);
  }
}
