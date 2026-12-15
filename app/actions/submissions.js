'use server';
import { revalidatePath } from 'next/cache';
import { requireStudent, requireTeacher, getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { after } from 'next/server';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Homework hand-ins: students send photos / a PDF / a note for one lecture; the teacher marks them.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd, k, max) => String(fd.get(k) ?? '').trim().slice(0, max);

export async function submitHomework(_p, fd) {
  const { sb, user, profile } = await requireStudent();
  const { t } = await getT();
  const lesson = String(fd.get('lesson_id') || '');
  if (!UUID.test(lesson)) return { error: t('This lesson was not found.', 'لم يتم العثور على هذا الدرس.') };
  const { data: l } = await sb.from('lessons').select('id, subject_id, title').eq('id', lesson).maybeSingle();
  if (!l) return { error: t('This lesson was not found.', 'لم يتم العثور على هذا الدرس.') };
  const re = new RegExp(`^${user.id}/${lesson}/[0-9a-f-]{36}\\.(jpg|pdf)$`);
  const files = [...new Set(fd.getAll('file').map(String))].filter((f) => re.test(f)).slice(0, 10);
  const body = str(fd, 'body', 2000) || null;
  if (!body && !files.length) return { error: t('Add a photo, a PDF or a note first.', 'أضف صورة أو ملف PDF أو ملاحظة أولًا.') };
  const { error } = await sb.from('lesson_submissions').insert({ lesson_id: lesson, subject_id: l.subject_id, student_id: user.id, body, files });
  if (error) return { error: t('Could not send it. This lesson may not accept hand-ins.', 'تعذّر الإرسال. قد لا يقبل هذا الدرس التسليم.') };
  // the admin hears when a student hands in homework
  if (!profile?.is_test) after(async () => {
    try {
      const { data: boss } = await supabaseAdmin().from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5);
      await pushTo((boss || []).map((b) => b.id), { title: 'تسليم واجب جديد · Homework handed in', body: `${profile?.full_name || profile?.student_code || ''} · ${l.title || ''}`.slice(0, 160), url: '/staff/submissions', tag: `hw-${user.id}-${lesson}` });
    } catch {}
  });
  revalidatePath(`/lesson/${lesson}/submit`);
  return { ok: true, n: Date.now() };
}

export async function withdrawHomework(fd) {
  const { sb, user } = await requireStudent();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  const { data: row } = await sb.from('lesson_submissions').select('lesson_id, files').eq('id', id).eq('student_id', user.id).eq('status', 'sent').maybeSingle();
  if (!row) return;
  await sb.from('lesson_submissions').delete().eq('id', id);
  revalidatePath(`/lesson/${row.lesson_id}/submit`);
}

// the teacher (or an assistant allowed to grade) marks a hand-in
export async function markHomework(fd) {
  const { sb, profile } = await getMe();
  if (!profile || !['admin', 'teacher', 'assistant'].includes(profile.role)) return;
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  const status = fd.get('status') === 'returned' ? 'returned' : 'seen';
  await sb.rpc('review_submission', { p_id: id, p_status: status, p_mark: str(fd, 'mark', 40), p_feedback: str(fd, 'feedback', 2000) });
  revalidatePath('/staff/submissions');
}

// a lecture asks students to hand in work (university courses; school students can always hand in)
export async function setAskSubmit(fd) {
  const { sb } = await requireTeacher();
  const id = String(fd.get('lesson_id') || '');
  if (!UUID.test(id)) return;
  await sb.from('lessons').update({ ask_submit: fd.get('on') === '1' }).eq('id', id);
  revalidatePath(`/staff/lesson/${id}`);
}
