import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// For the bell on team pages: chats this person may answer that wait for a reply, and how many are late
export async function GET() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ waiting: 0, late: 0 }, { headers: { 'Cache-Control': 'no-store' } });
  const { data } = await sb.rpc('staff_alerts');
  const r = data?.[0] || {};
  return NextResponse.json(
    { waiting: Number(r.waiting) || 0, late: Number(r.late) || 0, newest: r.newest || null },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
