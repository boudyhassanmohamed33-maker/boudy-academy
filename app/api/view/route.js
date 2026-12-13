import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// a student opened (or pressed play on) a lesson video; the database checks the student may see it
export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const lesson = String(body.lesson || '');
  const kind = body.kind === 'play' ? 'play' : 'open';
  if (!/^[0-9a-f-]{36}$/i.test(lesson)) return new NextResponse(null, { status: 204 });
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (user) await sb.rpc('log_lesson_view', { p_lesson: lesson, p_kind: kind });
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
