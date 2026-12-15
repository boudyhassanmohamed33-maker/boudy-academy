'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairoToISO } from '@/lib/cairoTime';
import { toEnDigits } from '@/lib/phone';
import { readTokens, findPeople } from '@/lib/people';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHA[b % ALPHA.length]).join('');
const refresh = () => { revalidatePath('/staff/promos'); revalidatePath('/dashboard'); };

// emails, mobile numbers and account codes (BA...), one per line or separated by commas / spaces.
// A code is turned into that person's email (or mobile), so the code matches them now and at sign-up.
async function readPeople(raw) {
  const { emails, codes, phones, bad } = readTokens(raw, 600);
  const out = new Set([...emails, ...phones]);
  if (codes.length) {
    const { found, error } = await findPeople(codes.join(' '), { max: 600 });
    if (error) return { people: [], bad: codes };
    for (const c of codes) {
      const p = found.find((x) => x.student_code === c);
      if (p?.email) out.add(String(p.email).toLowerCase());
      else if (p?.phone) out.add(p.phone);
      else bad.push(c);
    }
  }
  return { people: [...out], bad };
}

// Where the student sends the screenshot: the academy's WhatsApp / Messages, a group, a post on their page, or a comment.
// Only links that start with https:// are kept.
function readShare(fd, t) {
  const kind = ['group', 'post', 'comment'].includes(fd.get('share_kind')) ? fd.get('share_kind') : 'whatsapp';
  if (kind === 'whatsapp') return { share_kind: 'whatsapp', share_link: null };
  const raw = String(fd.get('share_link') || '').trim();
  let ok = null;
  try { const u = new URL(raw); if (u.protocol === 'https:' && u.hostname.includes('.') && !/[\s<>"]/.test(raw) && raw.length <= 500) ok = u.href; } catch { /* not a link */ }
  if (!ok) {
    return { error: kind === 'group' ? t('Paste the group link (it starts with https://).', 'الصق رابط الجروب (يبدأ بـ https://).')
      : kind === 'post' ? t('Paste your page link (it starts with https://).', 'الصق رابط صفحتك (يبدأ بـ https://).')
      : t('Paste the post link (it starts with https://).', 'الصق رابط المنشور (يبدأ بـ https://).') };
  }
  return { share_kind: kind, share_link: ok };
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
  const target = ['people', 'first', 'draw'].includes(fd.get('target')) ? fd.get('target') : 'random';
  const share = readShare(fd, t);
  if (share.error) return { error: share.error };
  const row = { code, subject_id, discount_kind, discount, target, share_kind: share.share_kind, share_link: share.share_link, note: String(fd.get('note') || '').trim().slice(0, 300) || null };
  let winners = 0;
  if (target === 'people') {
    const { people, bad } = await readPeople(String(fd.get('people') || ''));
    if (bad.length) return { error: t('Check these entries: ', 'راجع هذه البيانات: ') + bad.slice(0, 5).join(', ') };
    if (!people.length) return { error: t('Write at least one code, email or mobile number.', 'اكتب كودًا أو بريدًا أو رقم هاتف واحدًا على الأقل.') };
    if (people.length > 500) return { error: t('Up to 500 people per code.', 'حتى 500 شخص لكل كود.') };
    row.people = people;
  } else if (target === 'draw') {
    winners = Math.round(Number(toEnDigits(fd.get('winners'))) || 0);
    if (!(winners >= 1 && winners <= 1000)) return { error: t('Write how many students win, from 1 to 1000.', 'اكتب عدد الفائزين من 1 إلى 1000.') };
    row.draw_track = subject_id ? null : (String(fd.get('draw_track') || '') || null);
  } else {
    row.random_left = Math.max(1, Math.min(10000, Math.round(Number(toEnDigits(fd.get('random_left'))) || 0)));
    row.chance = target === 'first' ? 100 : Math.max(1, Math.min(100, Math.round(Number(toEnDigits(fd.get('chance'))) || 50)));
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
  if (target === 'draw') { const r = await sb.rpc('promo_draw', { p_promo: data.id, p_count: winners }); n = r.data || 0; }
  refresh();
  return {
    ok: target === 'draw'
      ? (n > 0
        ? t(`Code ${code} saved. ${n} student(s) won it in the draw and see it now. The list is under the code.`, `تم حفظ الكود ${code}. فاز به ${n} طالب في السحب ويظهر لهم الآن. القائمة تحت الكود.`)
        : t(`Code ${code} saved, but no student could be drawn (no registered students match). You can draw again later from the code.`, `تم حفظ الكود ${code}، لكن لا يوجد طلاب مسجلون مناسبون للسحب الآن. يمكنك السحب لاحقًا من خانة الكود.`))
      : target === 'people'
      ? t(`Code ${code} saved. ${n} registered student(s) see it now; the others see it when they sign up.`, `تم حفظ الكود ${code}. يظهر الآن لعدد ${n} من الطلاب المسجلين، ويظهر للباقين عند التسجيل.`)
      : target === 'first'
        ? t(`Code ${code} saved. The next ${row.random_left} student(s) who sign up get it, in sign-up order; then it stops by itself.`, `تم حفظ الكود ${code}. يحصل عليه أول ${row.random_left} طالب يسجّلون من الآن بترتيب التسجيل، ثم يتوقف تلقائيًا.`)
        : t(`Code ${code} saved. New students may get it at sign-up.`, `تم حفظ الكود ${code}. قد يظهر للطلاب الجدد عند التسجيل.`),
    reset: true,
  };
}

// add more people to a promo for chosen people
export async function addPromoPeople(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const { people, bad } = await readPeople(String(fd.get('people') || ''));
  if (bad.length) return { error: t('Check these entries: ', 'راجع هذه البيانات: ') + bad.slice(0, 5).join(', ') };
  if (!people.length) return { error: t('Write at least one code, email or mobile number.', 'اكتب كودًا أو بريدًا أو رقم هاتف واحدًا على الأقل.') };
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

// draw more winners for a "random draw" code
export async function drawMore(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const count = Math.round(Number(toEnDigits(fd.get('winners'))) || 0);
  if (!(count >= 1 && count <= 1000)) return { error: t('Write how many students win, from 1 to 1000.', 'اكتب عدد الفائزين من 1 إلى 1000.') };
  const { data, error } = await sb.rpc('promo_draw', { p_promo: id, p_count: count });
  if (error) return { error: t('Could not draw now. Please try again.', 'تعذر السحب الآن، برجاء المحاولة مرة أخرى.') };
  refresh();
  return data > 0
    ? { ok: t(`${data} more student(s) won.`, `فاز ${data} طالب آخرون.`) }
    : { error: t('No more students can be drawn for this code (or the code is stopped or ended).', 'لا يوجد طلاب آخرون يمكن سحبهم لهذا الكود (أو الكود موقوف أو منتهٍ).') };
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
