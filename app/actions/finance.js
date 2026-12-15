'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { after } from 'next/server';
import { getT } from '@/lib/lang';
import { pushTo } from '@/lib/push';

// The teacher's share of the money (the rest is the academy's). Only the admin sets it:
// the academy default, one teacher, or one course. A course's own share wins over the teacher's,
// and the teacher's over the default.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function setShare(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const scope = String(fd.get('scope') || '');
  const target = String(fd.get('target') || '');
  // the form asks the academy's percentage; it is kept as the teacher's (100 - academy)
  const ac = fd.has('academy') ? String(fd.get('academy') ?? '').trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)) : null;
  const raw = ac !== null ? (ac === '' ? '' : String(100 - Number(ac))) : String(fd.get('percent') ?? '').trim();
  if (ac !== null && ac !== '' && !(Number(ac) >= 0 && Number(ac) <= 100)) return { error: t('The percentage must be between 0 and 100.', 'النسبة يجب أن تكون بين 0 و100.') };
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

const num = (v) => Number(String(v ?? '').trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,،]/g, ''));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// One teacher's terms: does he take the money from his students (and open his courses himself)?
// The next transfer date and where he sends the academy's share.
export async function saveTeacherTerms(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const staff_id = String(fd.get('staff_id') || '');
  if (!UUID.test(staff_id)) return { error: t('Unknown teacher.', 'مدرس غير معروف.') };
  const { data: who } = await sb.from('profiles').select('role').eq('id', staff_id).maybeSingle();
  if (who?.role !== 'teacher') return { error: t('Unknown teacher.', 'مدرس غير معروف.') };
  const settle = String(fd.get('settle_on') || '').trim();
  if (settle && !DAY.test(settle)) return { error: t('Choose a valid date.', 'اختر تاريخًا صحيحًا.') };
  const pay_to = String(fd.get('pay_to') || '').trim().slice(0, 200) || null;
  const row = { staff_id, collects_self: fd.get('collects_self') === 'on', settle_on: settle || null, pay_to, updated_at: new Date().toISOString() };
  const { error } = await sb.from('teacher_terms').upsert(row, { onConflict: 'staff_id' });
  if (error) return { error: t('Could not save.', 'تعذّر الحفظ.') };
  revalidatePath('/staff', 'layout');
  return { ok: row.collects_self
    ? t('Saved. This teacher opens his own courses for students and owes the academy its share.', 'تم الحفظ. هذا المدرس يفتح كورساته للطلاب بنفسه، ويُسجَّل عليه نصيب الأكاديمية.')
    : t('Saved. Only you open this teacher\'s courses, and the academy owes him his share.', 'تم الحفظ. تفتح أنت كورسات هذا المدرس، ويُسجَّل له نصيبه على الأكاديمية.'), n: Date.now() };
}

// A transfer between a teacher and the academy, either way
export async function addSettlement(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const teacher_id = String(fd.get('teacher_id') || '');
  const direction = fd.get('direction') === 'to_teacher' ? 'to_teacher' : 'to_academy';
  const amount = num(fd.get('amount'));
  if (!UUID.test(teacher_id)) return { error: t('Unknown teacher.', 'مدرس غير معروف.') };
  if (!(amount > 0 && amount <= 1000000)) return { error: t('Enter an amount above 0.', 'أدخل مبلغًا أكبر من صفر.') };
  const note = String(fd.get('note') || '').trim().slice(0, 300) || null;
  const { error } = await sb.from('teacher_settlements').insert({ teacher_id, direction, amount: Math.round(amount * 100) / 100, note });
  if (error) return { error: t('Could not save.', 'تعذّر الحفظ.') };
  after(async () => {
    try {
      await pushTo([teacher_id], { title: 'BoUdy Academy', body: direction === 'to_academy' ? `تم تسجيل استلام ${amount} ج.م منك · Transfer received` : `تم تسجيل تحويل ${amount} ج.م لك · Paid to you`, url: '/staff/finance', tag: 'settle' });
    } catch (e) { console.error('[finance] notify failed', e?.message); }
  });
  revalidatePath('/staff/finance');
  return { ok: t('Transfer recorded.', 'تم تسجيل التحويل.'), n: Date.now() };
}

export async function deleteSettlement(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await sb.from('teacher_settlements').delete().eq('id', id);
  revalidatePath('/staff/finance');
}

// The admin corrects one opening: another price (e.g. after a promo code, 0 = no charge) or who took the money
export async function editSale(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const price = num(fd.get('price'));
  const coll = ['teacher', 'academy'].includes(fd.get('collector')) ? fd.get('collector') : null;
  if (!UUID.test(id)) return { error: t('Unknown item.', 'عنصر غير معروف.') };
  if (!(price >= 0 && price <= 1000000)) return { error: t('Enter a valid amount.', 'أدخل مبلغًا صحيحًا.') };
  const { error } = await sb.rpc('edit_access_sale', { p_id: id, p_price: price, p_collector: coll });
  if (error) return { error: t('Could not save.', 'تعذّر الحفظ.') };
  revalidatePath('/staff/finance');
  return { ok: t('Saved', 'تم الحفظ'), n: Date.now() };
}

export async function deleteSale(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await sb.from('access_sales').delete().eq('id', id);
  revalidatePath('/staff/finance');
}
