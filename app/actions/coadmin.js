'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { TEAM_ROLES } from '@/lib/roles';
import { findPerson } from '@/lib/people';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only the academy owner (the main admin) makes a trusted team member a co-admin, with the same powers as the
// admin, or takes that back. The database checks the owner too.
async function requireOwner() {
  const me = await requireAdmin();
  return me.profile?.is_owner ? me : null;
}

export async function makeCoAdmin(_p, fd) {
  const { t } = await getT();
  const me = await requireOwner();
  if (!me) return { error: t('Only the main admin can do this.', 'هذا متاح للمدير الرئيسي فقط.') };
  const email = String(fd.get('email') || '').trim().slice(0, 200);
  if (!email) return { error: t('Enter a code, email or mobile.', 'اكتب الكود أو البريد أو الرقم.') };
  // found by code, email or mobile (the owner is already checked), then read back with the owner's own rights
  const { person } = await findPerson(email);
  const { data: p } = person ? await me.sb.from('profiles').select('id, role, full_name, is_test, blocked, removed_at').eq('id', person.id).maybeSingle() : { data: null };
  if (!p || p.removed_at) return { error: t('No account matches this code, email or mobile.', 'لا يوجد حساب بهذا الكود أو البريد أو الرقم.') };
  if (p.role === 'admin') return { error: t('This account is already an admin.', 'هذا الحساب مدير بالفعل.') };
  if (!TEAM_ROLES.includes(p.role) || p.is_test) return { error: t('Add this person to the team first, then make them a co-admin.', 'أضف هذا الشخص إلى الفريق أولًا، ثم اجعله مديرًا مشاركًا.') };
  if (p.blocked) return { error: t('This account is suspended.', 'هذا الحساب موقوف.') };
  const { error } = await me.sb.from('profiles').update({ role: 'admin', staff_track: null }).eq('id', p.id).neq('role', 'admin');
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/team');
  return { ok: t(`${p.full_name || email} is now a co-admin.`, `أصبح ${p.full_name || email} مديرًا مشاركًا.`) };
}

export async function removeCoAdmin(fd) {
  const me = await requireOwner();
  if (!me) return;
  const id = String(fd.get('id') || '');
  const role = ['teacher', 'assistant', 'manager'].includes(fd.get('role')) ? String(fd.get('role')) : 'manager';
  if (!UUID.test(id) || id === me.user.id) return;
  await me.sb.from('profiles').update({ role }).eq('id', id).eq('role', 'admin').eq('is_owner', false);
  revalidatePath('/staff/team');
}
