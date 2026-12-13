import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// one minute of "time active" for the signed-in team member (the database ignores everyone else)
export async function POST() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new NextResponse(null, { status: 204 });
  await sb.rpc('touch_activity');
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
