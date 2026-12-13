import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// For the student's chat button: unread messages from the academy, unread team replies, and the newest time
export async function GET() {
  const none = { academy: 0, replies: 0, newest: null };
  const h = { headers: { 'Cache-Control': 'no-store' } };
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json(none, h);
    const { data } = await sb.rpc('my_unread');
    const r = (Array.isArray(data) ? data[0] : data) || {};
    return NextResponse.json({ academy: Number(r.academy) || 0, replies: Number(r.replies) || 0, newest: r.newest || null }, h);
  } catch {
    return NextResponse.json(none, h);
  }
}
