import { NextResponse } from 'next/server';
import { isDatabaseConfigured } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      cloudMode: process.env.NEXT_PUBLIC_CLOUD_MODE === 'true',
      databaseConfigured: isDatabaseConfigured(),
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
