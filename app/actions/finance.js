'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';

// The teacher's share of the money (the rest is the academy's). Only the admin sets it:
// the academy default, one teacher, or one course. A course's own share wins over the teacher's,
// and the teacher's over the default.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setShare(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const scope = String(fd.get('scope') || '');
  const target = String(fd.get('target') || '');
  const raw = String(fd.get('percent') ?? '').trim();
  if (scope !== 'default' && !UUID.test(target)) return { error: t('Unknown item.', 'عنصر غير معروف.') };
  const staff_id = scope === 'teacher' ? target : null;
  const subject_id = scope === 'course' ? target : null;
  // empty = go back to the wider share (not allowed for the default)
  if (raw === '') {
    if (scope === 'default') return { error: t('Enter a percentage.', 'أدخل نسبة.') };
    let q = sb.from('revenue_shares').delete();
    q = staff_id ? q.eq('staff_id', staff_id).is('subject_id', null) : q.eq('subject_id', subject_id).is('staff_id', null);
    const { error } = await q;
    if (error) return { error: t('Could not save.', 'تعذّر الحفظ.') };
    revalidatePath('/staff/finance');
    return { ok: t('Saved', 'تم الحفظ'), n: Date.now() };
  }
  const percent = Number(raw);
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return { error: t('The percentage must be between 0 and 100.', 'النسبة يجب أن تكون بين 0 و100.') };
  const row = { staff_id, subject_id, teacher_percent: Math.round(percent * 100) / 100, updated_at: new Date().toISOString() };
  let q = sb.from('revenue_shares').select('id');
  q = staff_id ? q.eq('staff_id', staff_id).is('subject_id', null) : subject_id ? q.eq('subject_id', subject_id).is('staff_id', null) : q.is('staff_id', null).is('subject_id', null);
  const { data: old } = await q.maybeSingle();
  const { error } = old ? await sb.from('revenue_shares').update(row).eq('id', old.id) : await sb.from('revenue_shares').insert(row);
  if (error) return { error: t('Could not save.', 'تعذّر الحفظ.') };
  revalidatePath('/staff/finance');
  return { ok: t('Saved', 'تم الحفظ'), n: Date.now() };
}
