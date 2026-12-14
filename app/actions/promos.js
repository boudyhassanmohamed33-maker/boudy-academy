'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairoToISO } from '@/lib/cairoTime';
import { normPhone, okPhone, okEmail, toEnDigits } from '@/lib/phone';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHA[b % ALPHA.length]).join('');
const refresh = () => { revalidatePath('/staff/promos'); revalidatePath('/dashboard'); };

// emails and mobile numbers, one per line or separated by commas / spaces
function readPeople(raw) {
  const out = new Set(), bad = [];
  toEnDigits(raw).split(/[\s,;،]+/).map((x) => x.trim()).filter(Boolean).forEach((x) => {
    if (x.includes('@')) { if (okEmail(x)) out.add(x.toLowerCase()); else bad.push(x); return; }
    const p = normPhone(x);
    if (okPhone(p)) out.add(p); else bad.push(x);
  });
  return { people: [...out], bad };
}

// The admin makes a promo code: for chosen people (emails / numbers), or shown to N random new students at sign-up.
export async function createPromo(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  let code = toEnDigits(fd.get('code')).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  if (!code) code = newCode();
  if (code.length < 4) return { error: t('The code needs 4 to 16 English letters or numbers.', 'الكود من 4 إلى 16 حرفًا إنجليزيًا أو رقمًا.') };
  const subject_id = String(fd.get('subject_id') || '') || null;
  const discount_kind = fd.get('discount_kind') === 'amount' ? 'amount' : 'percent';
  const discount = Math.round(Number(toEnDigits(fd.get('discount'))) * 100) / 100;
  if (!(discount > 0) || (discount_kind === 'percent' && discount > 100) || discount > 100000) {
    return { error: discount_kind === 'percent' ? t('Write a discount between 1 and 100 %.', 'اكتب نسبة خصم من 1 إلى 100٪.') : t('Write the discount amount in EGP.', 'اكتب مبلغ الخصم بالجنيه.') };
  }
  const target = fd.get('target') === 'people' ? 'people' : 'random';
  const row = { code, subject_id, discount_kind, discount, target, note: String(fd.get('note') || '').trim().slice(0, 300) || null };
  if (target === 'people') {
    const { people, bad } = readPeople(String(fd.get('people') || ''));
    if (bad.length) return { error: t('Check these entries: ', 'راجع هذه البيانات: ') + bad.slice(0, 5).join(', ') };
    if (!people.length) return { error: t('Write at least one email or mobile number.', 'اكتب بريدًا إلكترونيًا أو رقم هاتف واحدًا على الأقل.') };
    if (people.length > 500) return { error: t('Up to 500 people per code.', 'حتى 500 شخص لكل كود.') };
    row.people = people;
  } else {
    row.random_left = Math.max(1, Math.min(10000, Math.round(Number(toEnDigits(fd.get('random_left'))) || 0)));
    row.chance = Math.max(1, Math.min(100, Math.round(Number(toEnDigits(fd.get('chance'))) || 50)));
    if (!(Number(toEnDigits(fd.get('random_left'))) >= 1)) return { error: t('Write how many students get this code.', 'اكتب عدد الطلاب الذين يحصلون على الكود.') };
  }
  const exp = String(fd.get('expires_at') || '');
  if (exp) {
    const iso = cairoToISO(exp);
    if (!iso || new Date(iso) <= new Date()) return { error: t('The end date must be in the future.', 'يجب أن يكون تاريخ الانتهاء في المستقبل.') };
    row.expires_at = iso;
  }
  const { data, error } = await sb.from('promo_codes').insert(row).select('id').single();
  if (error) return { error: error.code === '23505' ? t('This code is already used. Choose another one.', 'هذا الكود مستخدم بالفعل، اختر كودًا آخر.') : t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  let n = 0;
  if (target === 'people') { const r = await sb.rpc('promo_offer_existing', { p_promo: data.id }); n = r.data || 0; }
  refresh();
  return {
    ok: target === 'people'
      ? t(`Code ${code} saved. ${n} registered student(s) see it now; the others see it when they sign up.`, `تم حفظ الكود ${code}. يظهر الآن لعدد ${n} من الطلاب المسجلين، ويظهر للباقين عند التسجيل.`)
      : t(`Code ${code} saved. New students may get it at sign-up.`, `تم حفظ الكود ${code}. قد يظهر للطلاب الجدد عند التسجيل.`),
    reset: true,
  };
}

// add more people to a promo for chosen people
export async function addPromoPeople(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const { people, bad } = readPeople(String(fd.get('people') || ''));
  if (bad.length) return { error: t('Check these entries: ', 'راجع هذه البيانات: ') + bad.slice(0, 5).join(', ') };
  if (!people.length) return { error: t('Write at least one email or mobile number.', 'اكتب بريدًا إلكترونيًا أو رقم هاتف واحدًا على الأقل.') };
  const { data: c } = await sb.from('promo_codes').select('people, target').eq('id', id).maybeSingle();
  if (!c || c.target !== 'people') return { error: t('Not found.', 'غير موجود.') };
  const all = [...new Set([...(c.people || []), ...people])];
  if (all.length > 500) return { error: t('Up to 500 people per code.', 'حتى 500 شخص لكل كود.') };
  const { error } = await sb.from('promo_codes').update({ people: all }).eq('id', id);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  const r = await sb.rpc('promo_offer_existing', { p_promo: id });
  refresh();
  return { ok: t(`Saved. ${r.data || 0} new registered student(s) see it now.`, `تم الحفظ. يظهر الآن لعدد ${r.data || 0} من الطلاب المسجلين الجدد.`) };
}

// stop or restart a code (a stopped code no longer works and is no longer offered)
export async function togglePromo(fd) {
  const { sb } = await requireAdmin();
  await sb.from('promo_codes').update({ active: fd.get('active') === '1' }).eq('id', String(fd.get('id') || ''));
  refresh();
}

export async function deletePromo(fd) {
  const { sb } = await requireAdmin();
  await sb.from('promo_codes').delete().eq('id', String(fd.get('id') || ''));
  refresh();
}

// The student types the code shown to them; the discount is then written next to the course price.
export async function redeemPromo(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || profile?.role !== 'student' || profile.blocked) return { error: t('Please sign in again.', 'برجاء تسجيل الدخول مرة أخرى.') };
  const code = toEnDigits(fd.get('code')).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return { error: t('Please write the code.', 'برجاء كتابة الكود.') };
  const { data, error } = await sb.rpc('redeem_promo', { p_code: code });
  if (error || !data) return { error: t('The code could not be checked right now. Please try again.', 'تعذر التحقق من الكود الآن، برجاء المحاولة مرة أخرى.') };
  if (!data.ok) {
    return { error: data.why === 'ended' ? t('This code has ended.', 'انتهت صلاحية هذا الكود.') : t('This code is not correct, or it is not yours.', 'هذا الكود غير صحيح أو غير مخصص لك.') };
  }
  revalidatePath('/dashboard');
  revalidatePath('/waiting');
  revalidatePath('/subjects', 'layout');
  return { ok: true, code: data.code, kind: data.kind, discount: Number(data.discount), subject: data.subject || null };
}
