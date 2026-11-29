import { NextRequest, NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/lib/db';
import { authorizeCaregiverRequest } from '@/lib/auth';
import { validateSettingsPayload } from '@/lib/validation';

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
      'SELECT shouting_confidence_threshold, screaming_confidence_threshold, fall_confidence_threshold, heartbeat_timeout_seconds, browser_notifications_enabled FROM caregiver_settings LIMIT 1'
    );
    return NextResponse.json({ settings: res.rows[0] ?? null }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('GET /api/settings failed', error);
    return fail('Could not load settings', 503);
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeCaregiverRequest(req);
  if (!auth.authorized) return fail('Authentication required', 401);

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  const settings = validateSettingsPayload(raw);
  if (!settings) return fail('Invalid settings payload', 400);
  if (!isDatabaseConfigured()) return fail('Database not configured', 503);

  try {
    const client = getDb();
    await client.query(
      `INSERT INTO caregiver_settings (
        id, shouting_confidence_threshold, screaming_confidence_threshold,
        fall_confidence_threshold, heartbeat_timeout_seconds, browser_notifications_enabled, updated_at
      ) VALUES ('default', $1, $2, $3, $4, $5, now())
      ON CONFLICT (id) DO UPDATE SET
        shouting_confidence_threshold = EXCLUDED.shouting_confidence_threshold,
        screaming_confidence_threshold = EXCLUDED.screaming_confidence_threshold,
        fall_confidence_threshold = EXCLUDED.fall_confidence_threshold,
        heartbeat_timeout_seconds = EXCLUDED.heartbeat_timeout_seconds,
        browser_notifications_enabled = EXCLUDED.browser_notifications_enabled,
        updated_at = now()`,
      [
        settings.shouting_confidence_threshold,
        settings.screaming_confidence_threshold,
        settings.fall_confidence_threshold,
        settings.heartbeat_timeout_seconds,
        settings.browser_notifications_enabled,
      ]
    );
    return NextResponse.json({ ok: true, settings });
  } catch (error) {
    console.error('POST /api/settings failed', error);
    return fail('Could not save settings', 503);
  }
}
