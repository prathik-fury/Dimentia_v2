import { NextRequest, NextResponse } from 'next/server';
import { authenticateDeviceRequest, getDb, isDatabaseConfigured } from '@/lib/db';
import { authorizeCaregiverRequest } from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { validateGameSessionPayload } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fail = (message: string, status: number, extraHeaders?: Record<string, string>) =>
  NextResponse.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store', ...extraHeaders } }
  );

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`games:get:${ip}`, 120, 60_000);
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
    const deviceIdParam = req.nextUrl.searchParams.get('device_id');
    const gameTypeParam = req.nextUrl.searchParams.get('game_type');

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (auth.caregiverId) {
      params.push(auth.caregiverId);
      conditions.push(`EXISTS (SELECT 1 FROM devices d WHERE d.id::text = gs.device_id::text AND d.caregiver_id = $${params.length}::uuid)`);
    }
    if (deviceIdParam) {
      params.push(deviceIdParam);
      conditions.push(`gs.device_id::text = $${params.length}`);
    }
    if (gameTypeParam === 'memory_match' || gameTypeParam === 'sequence_memory') {
      params.push(gameTypeParam);
      conditions.push(`gs.game_type = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await client.query(
      `SELECT gs.id::text AS id, gs.device_id::text AS device_id, gs.session_id, gs.game_type,
              gs.duration_seconds, gs.moves, gs.correct_answers, gs.incorrect_attempts,
              gs.highest_level, gs.avg_response_ms, gs.score, gs.completion_status,
              gs.played_at, gs.created_at
       FROM game_sessions gs
       ${whereClause}
       ORDER BY gs.played_at DESC
       LIMIT 250`,
      params
    );

    return NextResponse.json({ sessions: res.rows }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('GET /api/game-sessions failed', error);
    return fail('Could not load game sessions', 503);
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`games:post:${ip}`, 90, 60_000);
  if (!rl.allowed) {
    return fail('Rate limit exceeded', 429, { 'Retry-After': String(rl.retryAfterSeconds) });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return fail('Invalid JSON', 400);
  }

  const session = validateGameSessionPayload(raw);
  if (!session) {
    return fail('Invalid game session payload', 400);
  }

  const deviceAuth = await authenticateDeviceRequest(req, session.device_id);
  if (!deviceAuth.authorized || !deviceAuth.deviceId) {
    return fail('Unauthorized device', 401);
  }

  if (!isDatabaseConfigured()) {
    return fail('Database not configured', 503);
  }

  try {
    const client = getDb();
    const res = await client.query(
      `INSERT INTO game_sessions (
        device_id, session_id, game_type, duration_seconds, moves,
        correct_answers, incorrect_attempts, highest_level, avg_response_ms,
        score, completion_status, played_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, COALESCE($12::timestamptz, now()))
      ON CONFLICT (session_id) DO UPDATE SET
        duration_seconds = EXCLUDED.duration_seconds,
        moves = EXCLUDED.moves,
        correct_answers = EXCLUDED.correct_answers,
        incorrect_attempts = EXCLUDED.incorrect_attempts,
        highest_level = EXCLUDED.highest_level,
        avg_response_ms = EXCLUDED.avg_response_ms,
        score = EXCLUDED.score,
        completion_status = EXCLUDED.completion_status
      RETURNING id::text AS id, session_id`,
      [
        deviceAuth.deviceId,
        session.session_id,
        session.game_type,
        session.duration_seconds,
        session.moves,
        session.correct_answers,
        session.incorrect_attempts,
        session.highest_level,
        session.avg_response_ms,
        session.score,
        session.completion_status,
        session.played_at ?? null,
      ]
    );

    return NextResponse.json(
      { ok: true, id: res.rows[0]?.id, session_id: session.session_id },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('POST /api/game-sessions failed', error);
    return fail('Could not save game session', 503);
  }
}
