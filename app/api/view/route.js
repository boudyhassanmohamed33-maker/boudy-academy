import { NextResponse } from 'next/server';
import { after } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { pushTo } from '@/lib/push';

// a student opened, pressed play on, or finished a lesson video; the database checks the student may see it,
// counts the view against the lesson's limit and tells the admin the first time the lesson is watched to the end
export async function POST(request) {
  let body = {};
  try { body = await request.json(); } catch {}
  const lesson = String(body.lesson || '');
  const kind = ['open', 'play', 'done'].includes(body.kind) ? body.kind : 'open';
  if (!/^[0-9a-f-]{36}$/i.test(lesson)) return new NextResponse(null, { status: 204 });
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return new NextResponse(null, { status: 204 });
  const { data, error } = await sb.rpc('log_lesson_view2', { p_lesson: lesson, p_kind: kind });
  if (error) {
    // the update's SQL is not run yet: count as before
    if (kind !== 'done') await sb.rpc('log_lesson_view', { p_lesson: lesson, p_kind: kind });
    return NextResponse.json({}, { headers: { 'Cache-Control': 'no-store' } });
  }
  const out = data && typeof data === 'object' ? data : {};
  if (out.first_done) {
    after(async () => {
      try {
        const ad = supabaseAdmin();
        const [{ data: me }, { data: l }, { data: boss }] = await Promise.all([
          ad.from('profiles').select('full_name, student_code, is_test').eq('id', user.id).maybeSingle(),
          ad.from('lessons').select('title, subjects(name)').eq('id', lesson).maybeSingle(),
          ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
        ]);
        if (me?.is_test) return;
        await pushTo((boss || []).map((b) => b.id), {
          title: 'طالب أنهى حصة · Lesson finished',
          body: `${me?.full_name || me?.student_code || ''} · ${l?.title || ''}${l?.subjects?.name ? ` · ${l.subjects.name}` : ''}`.slice(0, 160),
          url: `/staff/students/${user.id}`, tag: `done-${user.id}-${lesson}`,
        });
      } catch {}
    });
  }
  return NextResponse.json({ blocked: !!out.blocked, left: out.left ?? null }, { headers: { 'Cache-Control': 'no-store' } });
}
