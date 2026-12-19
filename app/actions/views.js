'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { pushTo, keepRecipients } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// a student who used all the views of a lesson video asks for more
export async function requestViews(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || profile?.role !== 'student' || profile.blocked) return { error: t('Not allowed.', 'غير مسموح.') };
  const lesson = String(fd.get('lesson_id') || '');
  const note = String(fd.get('note') || '').trim().slice(0, 300);
  if (!UUID.test(lesson)) return { error: t('Unknown lesson.', 'حصة غير معروفة.') };
  const { error } = await sb.rpc('request_views', { p_lesson: lesson, p_note: note || null });
  if (error) return { error: t('Could not send the request.', 'تعذر إرسال الطلب.') };
  after(async () => {
    try {
      const ad = supabaseAdmin();
      const { data: l } = await ad.from('lessons').select('title, subject_id, subjects(teacher_id)').eq('id', lesson).maybeSingle();
      const { data: boss } = await ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5);
      const to = new Set((boss || []).map((b) => b.id));
      if (l?.subjects?.teacher_id) to.add(l.subjects.teacher_id);
      await pushTo(await keepRecipients([...to], user.id), { title: 'طلب مشاهدات إضافية · Extra views', body: `${profile.full_name || profile.student_code || ''} · ${l?.title || ''}`.slice(0, 160), url: '/staff/views', tag: `views-${user.id}-${lesson}` });
    } catch {}
  });
  revalidatePath(`/watch/lesson/${lesson}`);
  return { ok: t('Request sent. You will be notified when it is approved.', 'تم إرسال الطلب. سيصلك إشعار عند الموافقة.') };
}

// the admin, the course teacher or an admin assistant with "requests" on gives more views (or declines)
export async function decideViews(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'teacher', 'manager'].includes(profile.role)) return;
  const id = String(fd.get('id') || '');
  const ok = fd.get('ok') === '1';
  const extra = Math.max(1, Math.min(20, parseInt(String(fd.get('extra') || '1'), 10) || 1));
  if (!UUID.test(id)) return;
  const { data: sid, error } = await sb.rpc('decide_views', { p_id: id, p_ok: ok, p_extra: extra });
  if (!error && sid) {
    after(async () => {
      try {
        const { data: r } = await supabaseAdmin().from('view_requests').select('lesson_id, lessons(title)').eq('id', id).maybeSingle();
        await pushTo([sid], ok
          ? { title: 'BoUdy Academy', body: `تمت الموافقة على مشاهدات إضافية · Extra views approved: ${r?.lessons?.title || ''}`.slice(0, 160), url: `/watch/lesson/${r?.lesson_id}`, tag: `views-${id}` }
          : { title: 'BoUdy Academy', body: `لم تتم الموافقة على طلب المشاهدات · Extra views declined: ${r?.lessons?.title || ''}`.slice(0, 160), url: '/dashboard', tag: `views-${id}` });
      } catch {}
    });
  }
  revalidatePath('/staff/views');
}
