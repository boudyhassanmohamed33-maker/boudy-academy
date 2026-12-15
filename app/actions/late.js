'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { pushTo } from '@/lib/push';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// the staff reopen a student held for being late (the admin, an admin assistant with "students" on, or the course teacher)
export async function reopenLate(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || !profile || profile.blocked || !['admin', 'manager', 'teacher'].includes(profile.role)) return { error: t('Not allowed.', 'غير مسموح.') };
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return { error: t('Unknown student.', 'طالب غير معروف.') };
  const { error } = await sb.rpc('late_clear', { p_student: id });
  if (error) return { error: t('Could not reopen the account.', 'تعذر إعادة فتح الحساب.') };
  after(() => pushTo([id], { title: 'BoUdy Academy', body: 'تمت إعادة فتح حسابك · Your account is open again', url: '/dashboard', tag: `reopen-${id}` }));
  revalidatePath(`/staff/students/${id}`);
  return { ok: t('The account is open again.', 'تمت إعادة فتح الحساب.') };
}
