import { createClient } from '@supabase/supabase-js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

const FALLBACK_SESSION_SECRET = randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.APP_SESSION_SECRET && process.env.APP_SESSION_SECRET.length >= 16
    ? process.env.APP_SESSION_SECRET
    : FALLBACK_SESSION_SECRET;
}

export function isSupabaseAuthConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

export function isPasscodeAuthConfigured(): boolean {
  return Boolean(process.env.CAREGIVER_ACCESS_CODE && process.env.CAREGIVER_ACCESS_CODE.trim().length > 0);
}

export function signCaregiverToken(label: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: label,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 12,
    })
  ).toString('base64url');
  const sig = createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyCaregiverToken(token: string): { sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return { sub: parsed.sub || 'Caregiver' };
  } catch {
    return null;
  }
}

export interface CaregiverContext {
  authorized: boolean;
  caregiverId: string | null;
  caregiverLabel: string;
  authMode: 'supabase' | 'passcode' | 'open';
}

export async function authorizeCaregiverRequest(req: NextRequest): Promise<CaregiverContext> {
  const authHeader = req.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (isSupabaseAuthConfigured()) {
    if (!bearer) {
      return { authorized: false, caregiverId: null, caregiverLabel: '', authMode: 'supabase' };
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const supabase = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await supabase.auth.getUser(bearer);
    if (error || !data.user) {
      return { authorized: false, caregiverId: null, caregiverLabel: '', authMode: 'supabase' };
    }
    return {
      authorized: true,
      caregiverId: data.user.id,
      caregiverLabel: data.user.email || 'Authenticated Caregiver',
      authMode: 'supabase',
    };
  }

  if (isPasscodeAuthConfigured()) {
    if (!bearer) {
      return { authorized: false, caregiverId: null, caregiverLabel: '', authMode: 'passcode' };
    }
    const verified = verifyCaregiverToken(bearer);
    if (!verified) {
      return { authorized: false, caregiverId: null, caregiverLabel: '', authMode: 'passcode' };
    }
    return {
      authorized: true,
      caregiverId: null,
      caregiverLabel: verified.sub,
      authMode: 'passcode',
    };
  }

  return {
    authorized: true,
    caregiverId: null,
    caregiverLabel: 'Caregiver',
    authMode: 'open',
  };
}
