'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { isAdmin, isTeacher } from '@/lib/roles';
import { pushTo, keepRecipients } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { courseFile, READER_KINDS } from '@/lib/files';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A student asks to print one PDF file. The site checks he may open that file; the database checks the course.
export async function requestPrint(kind, fileId) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.role !== 'student' || profile.blocked) return { error: 'not allowed' };
  if (!READER_KINDS.includes(kind) || !UUID.test(String(fileId || ''))) return { error: 'bad file' };
  const f = await courseFile(kind, fileId, user.id);
  if (!f.ok || !f.subjectId) return { error: 'not allowed' };
  const { data, error } = await sb.rpc('request_print_file', { p_subject: f.subjectId, p_kind: kind, p_file: fileId, p_title: f.title || '' });
  if (error) return { error: 'not allowed' };
  if (data === 'pending') {
    after(async () => {
      // the admin and the course's teacher(s) decide
      const ad = supabaseAdmin();
      const [{ data: boss }, { data: subj }, { data: linked }] = await Promise.all([
        ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
        ad.from('subjects').select('teacher_id').eq('id', f.subjectId).maybeSingle(),
        ad.from('staff_subjects').select('staff_id, profiles!inner(role, blocked)').eq('subject_id', f.subjectId).eq('profiles.role', 'teacher').eq('profiles.blocked', false).limit(10),
      ]);
      const who = [...new Set([...(boss || []).map((b) => b.id), subj?.teacher_id, ...(linked || []).map((x) => x.staff_id)].filter(Boolean))];
      await pushTo(await keepRecipients(who, user.id), { title: 'طلب طباعة · Print request', body: `${profile.full_name || ''} · ${f.title || ''}`, url: '/staff/prints', tag: 'prints' });
    });
  }
  return { status: data };
}

// The student presses Print: one approval = one print. The approval is spent before the print window opens.
export async function spendPrint(kind, fileId) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.role !== 'student' || profile.blocked) return { ok: false };
  if (!READER_KINDS.includes(kind) || !UUID.test(String(fileId || ''))) return { ok: false };
  const f = await courseFile(kind, fileId, user.id);
  if (!f.ok || !f.subjectId) return { ok: false };
  const { data, error } = await sb.rpc('use_print', { p_subject: f.subjectId, p_kind: kind, p_file: fileId });
  if (error || data !== true) return { ok: false };
  revalidatePath('/staff/prints');
  return { ok: true };
}

// The admin, or the course's teacher, approves, declines, or takes back print access for one file
export async function decidePrint(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !(isAdmin(profile) || isTeacher(profile) || profile.role === 'manager')) return;
  const id = String(fd.get('id') || '');
  const to = fd.get('to') === 'approved' ? 'approved' : 'rejected';
  if (!UUID.test(id)) return;
  const { error } = await sb.rpc('decide_print', { p_id: id, p_to: to });
  if (!error && to === 'approved') {
    after(async () => {
      const { data: r } = await sb.from('print_requests').select('student_id, subject_id, file_kind, file_id, file_title, subjects(name)').eq('id', id).maybeSingle();
      if (r) await pushTo([r.student_id], {
        title: 'BoUdy Academy',
        body: `Printing is open · الطباعة متاحة: ${r.file_title || r.subjects?.name || ''}`,
        url: r.file_id ? `/read/${r.file_kind}/${r.file_id}` : `/subjects/${r.subject_id}`,
        tag: `print-${r.file_id || r.subject_id}`,
      });
    });
  }
  revalidatePath('/staff/prints');
}
