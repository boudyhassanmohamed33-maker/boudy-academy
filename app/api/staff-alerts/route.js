import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// For the bell on team pages: chats this person may answer that wait for a reply, how many are late,
// new academy messages for them, and students' access requests that nobody has handled yet.
export async function GET() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  const none = { waiting: 0, late: 0, academy: 0, requests: 0 };
  if (!user) return NextResponse.json(none, { headers: { 'Cache-Control': 'no-store' } });
  const [{ data }, inbox, { data: req }] = await Promise.all([
    sb.rpc('staff_alerts'),
    sb.from('academy_inbox').select('message_id', { count: 'exact', head: true }).eq('student_id', user.id).is('read_at', null),
    sb.rpc('my_access_requests_waiting'),
  ]);
  const r = data?.[0] || {};
  return NextResponse.json(
    { waiting: Number(r.waiting) || 0, late: Number(r.late) || 0, newest: r.newest || null, academy: Number(inbox?.count) || 0, requests: Number(req) || 0 },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
