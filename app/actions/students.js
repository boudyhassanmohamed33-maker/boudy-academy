'use server';
import { revalidatePath } from 'next/cache';
import { getMe, requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { toEnDigits, normMustId, okMustId } from '@/lib/phone';

const UUID = /^[0-9a-f-]{36}$/i;

// Live search while the staff member types: university ID, student code, name, email or mobile.
// It reads with the staff member's own rights, so each one sees only the students they may see.
export async function findStudents(q) {
  const me = await getMe();
  if (!me.user || !['admin', 'manager', 'teacher'].includes(me.profile?.role)) return [];
  const raw = String(q ?? '').trim().slice(0, 60);
  const term = toEnDigits(raw).replace(/[%,()*"\\]/g, '').trim();
  if (term.length < 2) return [];
  const digits = term.replace(/[\s-]/g, '');
  const ors = [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`, `student_code.ilike.%${term}%`];
  if (/^\+?\d{2,}$/.test(digits)) ors.push(`phone.ilike.%${digits}%`, `must_id.ilike.%${digits}%`);
  const { data } = await me.sb.from('profiles')
    .select('id, full_name, email, phone, student_code, must_id, avatar_path, is_test')
    .eq('role', 'student').is('removed_at', null).or(ors.join(',')).order('created_at', { ascending: false }).limit(8);
  return (data || []).map((s) => ({ id: s.id, name: s.full_name || '', email: s.email || '', phone: s.phone || '', code: s.student_code || '', must: s.must_id || '', avatar: s.avatar_path || '', test: !!s.is_test }));
}

// The admin writes or fixes a MUST student's university ID (empty removes it).
export async function setMustId(_p, fd) {
  await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return { error: t('Unknown student.', 'طالب غير معروف.') };
  const mid = normMustId(fd.get('must_id'));
  if (mid && !okMustId(mid)) return { error: t('The university ID is numbers only (5 to 12 digits).', 'الرقم الجامعي أرقام فقط (من 5 إلى 12 رقمًا).') };
  const ad = supabaseAdmin();
  if (mid) {
    const { data: used } = await ad.from('profiles').select('id').eq('must_id', mid).eq('is_test', false).neq('id', id).limit(1);
    if (used?.length) return { error: t('Another student account already has this university ID.', 'هذا الرقم الجامعي مسجل بحساب طالب آخر.') };
  }
  const { error } = await ad.from('profiles').update({ must_id: mid || null }).eq('id', id).eq('role', 'student');
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath(`/staff/students/${id}`);
  revalidatePath('/staff/students');
  return { ok: mid ? t('Saved.', 'تم الحفظ.') : t('Removed.', 'تم الحذف.') };
}

// Round 32: the admin hides a student from teachers, the scientific and admin teams and other students (rankings).
// A hidden student is opened for free, so any course openings already written in the sales log for them are
// removed (they add nothing to a teacher's money). Showing the student again does not bring those back.
export async function setHidden(_p, fd) {
  await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return { error: t('Unknown student.', 'طالب غير معروف.') };
  const hide = fd.get('hidden') === '1';
  const ad = supabaseAdmin();
  const { error } = await ad.from('profiles').update({ hidden: hide }).eq('id', id).eq('role', 'student');
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  if (hide) await ad.from('access_sales').delete().eq('student_id', id);
  revalidatePath(`/staff/students/${id}`);
  revalidatePath('/staff/students');
  return { ok: hide
    ? t('Hidden. Open the courses you want for this student from «Manage access»; nobody but you sees them.', 'تم الإخفاء. افتح للطالب الكورسات اللي تحبها من «إدارة الوصول»، ومحدش غيرك هيشوفه.')
    : t('The student is visible to the team again.', 'الطالب ظاهر للفريق مرة أخرى.') };
}
