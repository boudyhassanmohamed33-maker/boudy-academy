'use server';
import { revalidatePath } from 'next/cache';
import { requireStudent, requireTeacher, getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { after } from 'next/server';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { removeGradedFiles, removeFilesNow } from '@/lib/homework';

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
  const { error } = await sb.from('lesson_submissions').delete().eq('id', id);
  // the files of a hand-in taken back leave the server too
  if (!error && row.files?.length) after(() => removeFilesNow(row.files.filter((f) => String(f).startsWith(`${user.id}/`))));
  revalidatePath(`/lesson/${row.lesson_id}/submit`);
}

// the admin, the course's teacher or a scientific-team member allowed to grade marks a hand-in («تم التصحيح» or
// «إعادة بملاحظات»). The database checks who may grade this course. The student sees the grade and the notes at once,
// gets a notification, and the hand-in's files are deleted from the server right after (the daily clean-up
// retries any that failed, so they are gone within 24 hours).
export async function markHomework(fd) {
  const { sb, profile } = await getMe();
  if (!profile || !['admin', 'teacher', 'assistant'].includes(profile.role)) return;
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  const status = fd.get('status') === 'returned' ? 'returned' : 'seen';
  const { error } = await sb.rpc('review_submission', { p_id: id, p_status: status, p_mark: str(fd, 'mark', 40), p_feedback: str(fd, 'feedback', 2000) });
  if (!error) {
    after(async () => {
      try { await removeGradedFiles([id]); } catch { /* the daily clean-up tries again */ }
      try {
        const { data: s } = await supabaseAdmin().from('lesson_submissions').select('student_id, lesson_id, mark, lessons(title)').eq('id', id).maybeSingle();
        if (s?.student_id) {
          await pushTo([s.student_id], {
            title: status === 'returned' ? 'واجبك رجع بملاحظات · Homework returned' : 'تم تصحيح واجبك · Homework graded',
            body: `${s.lessons?.title || ''}${s.mark ? ` · ${s.mark}` : ''}`.slice(0, 160),
            url: `/lesson/${s.lesson_id}/submit`, tag: `hw-graded-${id}`,
          });
        }
      } catch { /* a notification never stops grading */ }
    });
  }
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
