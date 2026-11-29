import { NextRequest, NextResponse } from 'next/server';
import { ensureUpgradeTables, getDb, isDatabaseConfigured } from '@/lib/db';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateAcknowledgePayload, validateBulkAcknowledgePayload } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (message: string, status: number) =>
  NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET() {
  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  try {
    await ensureUpgradeTables();
    const client = getDb();
    const res = await client.query(
      'SELECT id::text AS id, event_id::text AS event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at FROM alert_acknowledgements ORDER BY created_at DESC LIMIT 300'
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

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  const bulk = validateBulkAcknowledgePayload(raw);
  if (bulk) {
    try {
      await ensureUpgradeTables();
      const client = getDb();
      const idStrings = bulk.event_ids.map((v) => String(v));
      const eventsRes = await client.query<{ id: string; created_at: string; device_id: string }>(
        'SELECT id::text AS id, created_at, device_id::text AS device_id FROM events WHERE id::text = ANY($1::text[])',
        [idStrings]
      );
      if (eventsRes.rows.length === 0) {
        return fail('No matching events found', 404);
      }

      const inserted = [];
      for (const ev of eventsRes.rows) {
        const eventCreated = new Date(ev.created_at).getTime();
        const responseTimeSeconds = Number.isFinite(eventCreated)
          ? Math.max(0, Math.round((Date.now() - eventCreated) / 1000))
          : null;
        const res = await client.query(
          `INSERT INTO alert_acknowledgements (event_id, device_id, status, caregiver_label, note, response_time_seconds)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id::text AS id, event_id::text AS event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at`,
          [
            ev.id,
            ev.device_id,
            bulk.status,
            bulk.caregiver_label || 'Caregiver',
            bulk.note,
            responseTimeSeconds,
          ]
        );
        if (res.rows[0]) inserted.push(res.rows[0]);
      }

      return NextResponse.json({ ok: true, acknowledgements: inserted }, { status: 201 });
    } catch (error) {
      console.error('POST /api/alerts/acknowledge (bulk) failed', error);
      return fail('Could not save acknowledgements', 503);
    }
  }

  const payload = validateAcknowledgePayload(raw);
  if (!payload) return fail('Invalid acknowledgement payload', 400);

  try {
    await ensureUpgradeTables();
    const client = getDb();
    const eventCheck = await client.query<{ id: string; created_at: string; device_id: string }>(
      'SELECT id::text AS id, created_at, device_id::text AS device_id FROM events WHERE id::text = $1 LIMIT 1',
      [String(payload.event_id)]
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
       RETURNING id::text AS id, event_id::text AS event_id, device_id::text AS device_id, status, caregiver_label, note, response_time_seconds, created_at`,
      [
        eventCheck.rows[0].id,
        eventCheck.rows[0].device_id,
        payload.status,
        payload.caregiver_label || 'Caregiver',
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
