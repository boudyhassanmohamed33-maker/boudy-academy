'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { isAdmin, isManager } from '@/lib/roles';
import { pushTo } from '@/lib/push';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A student asks to print the PDFs of one course (checked in the database: a student with access to that course)
export async function requestPrint(subjectId) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.role !== 'student' || profile.blocked) return { error: 'not allowed' };
  if (!UUID.test(String(subjectId || ''))) return { error: 'bad course' };
  const { data, error } = await sb.rpc('request_print', { p_subject: subjectId });
  if (error) return { error: 'not allowed' };
  if (data === 'pending') {
    after(async () => {
      const { data: boss } = await sb.from('profiles').select('id').in('role', ['admin', 'manager']).eq('blocked', false).limit(50);
      await pushTo((boss || []).map((b) => b.id), { title: 'طلب طباعة · Print request', body: profile.full_name || '', url: '/staff/prints', tag: 'prints' });
    });
  }
  return { status: data };
}

// The admin or the admin assistant approves, declines, or takes back print access
export async function decidePrint(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !(isAdmin(profile) || isManager(profile))) return;
  const id = String(fd.get('id') || '');
  const to = fd.get('to') === 'approved' ? 'approved' : 'rejected';
  if (!UUID.test(id)) return;
  const { error } = await sb.rpc('decide_print', { p_id: id, p_to: to });
  if (!error && to === 'approved') {
    after(async () => {
      const { data: r } = await sb.from('print_requests').select('student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
      if (r) await pushTo([r.student_id], { title: 'BoUdy Academy', body: `Printing is open · الطباعة متاحة: ${r.subjects?.name || ''}`, url: `/subjects/${r.subject_id}`, tag: `print-${r.subject_id}` });
    });
  }
  revalidatePath('/staff/prints');
}
