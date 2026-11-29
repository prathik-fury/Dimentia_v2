import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import {
  isPasscodeAuthConfigured,
  isSupabaseAuthConfigured,
  signCaregiverToken,
} from '@/lib/auth';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      supabaseAuthEnabled: isSupabaseAuthConfigured(),
      passcodeAuthEnabled: isPasscodeAuthConfigured(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit(`auth:post:${ip}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many attempts. Try again shortly.' }, { status: 429 });
  }

  if (!isPasscodeAuthConfigured()) {
    return NextResponse.json({ error: 'Passcode authentication is not configured.' }, { status: 400 });
  }

  let body: { passcode?: unknown; label?: unknown };
  try {
    body = (await req.json()) as { passcode?: unknown; label?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const supplied = typeof body.passcode === 'string' ? body.passcode : '';
  const expected = process.env.CAREGIVER_ACCESS_CODE || '';
  if (
    !supplied ||
    supplied.length !== expected.length ||
    !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
  ) {
    return NextResponse.json({ error: 'Invalid caregiver access code' }, { status: 401 });
  }

  const label =
    typeof body.label === 'string' && body.label.trim().length > 0
      ? body.label.trim().slice(0, 60)
      : 'Caregiver';
  const token = signCaregiverToken(label);

  return NextResponse.json({ token, caregiverLabel: label }, { headers: { 'Cache-Control': 'no-store' } });
}
