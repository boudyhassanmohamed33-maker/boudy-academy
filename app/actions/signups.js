'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, requireAdminOrManager } from '@/lib/auth';
import { isFaculty } from '@/lib/faculties';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Approve or decline a school / preparatory sign-up (the admin or the admin assistant, after calling the student
// or their guardian). A declined student can be approved later.
export async function decideSignup(fd) {
  const { sb } = await requireAdminOrManager();
  const id = String(fd.get('id') || '');
  const to = fd.get('to') === 'approved' ? 'approved' : fd.get('to') === 'rejected' ? 'rejected' : '';
  if (!UUID.test(id) || !to) return;
  await sb.rpc('decide_signup', { p_id: id, p_to: to });
  revalidatePath('/staff/signups');
  revalidatePath('/staff/students');
}

// The admin moves a student to another track / faculty / year (e.g. a new school year). Approval stays as it is.
export async function setStudentPackage(_p, fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return { error: 'Unknown student.' };
  const uni = String(fd.get('university_id') || '');
  const { data: u } = UUID.test(uni) ? await sb.from('universities').select('id, kind').eq('id', uni).maybeSingle() : { data: null };
  if (!u) return { error: 'Choose a track.' };
  const fac = String(fd.get('faculty') || ''), y = String(fd.get('study_year') || '');
  const faculty = u.kind === 'uni' && (await isFaculty(fac)) ? fac : null;
  const study_year = u.kind === 'prep' ? 'prep3'
    : u.kind === 'school' ? (['sec1', 'sec2', 'sec3'].includes(y) ? y : null)
      : ['1', '2', '3', '4'].includes(y) || (y === 'p' && faculty === 'eng') ? y : null;
  const grade = { sec1: 'Grade 1', sec2: 'Grade 2', sec3: 'Grade 3', prep3: 'Prep 3' }[study_year] || null;
  const patch = { university_id: u.id, faculty, study_year };
  if (u.kind !== 'uni') patch.grade = grade;
  const { error } = await sb.from('profiles').update(patch).eq('id', id).eq('role', 'student');
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath(`/staff/students/${id}`);
  revalidatePath('/staff/students');
  return { ok: 'Saved.' };
}
