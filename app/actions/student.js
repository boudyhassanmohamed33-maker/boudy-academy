'use server';
import { getT } from '@/lib/lang';
import crypto from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireStudent } from '@/lib/auth';
import { isFaculty } from '@/lib/faculties';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createIntention, paymobEnabled } from '@/lib/paymob';
import { termPrice } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import { normPhone, okPhone, normWhats, okWhats, normMustId, okMustId } from '@/lib/phone';
import { isMust } from '@/lib/tracks';

// Choosing a track. A university student may only move to another university; Thanaweya Amma and
// preparatory students stay where the academy approved them (the database refuses anything else too).
export async function setUniversity(fd) {
  const { sb, user, profile } = await requireStudent();
  const uni = String(fd.get('university_id') || '');
  const { data: nu } = uni ? await sb.from('universities').select('id, kind').eq('id', uni).maybeSingle() : { data: null };
  if (!nu) redirect('/universities');
  const { data: old } = profile.university_id ? await sb.from('universities').select('kind').eq('id', profile.university_id).maybeSingle() : { data: null };
  if (old && !(old.kind === 'uni' && nu.kind === 'uni')) redirect('/universities?no=1');
  const patch = { university_id: nu.id };
  if (!old && nu.kind === 'prep') patch.study_year = 'prep3';
  await sb.from('profiles').update(patch).eq('id', user.id);
  revalidatePath('/subjects');
  revalidatePath('/dashboard');
  redirect('/dashboard');
}

// a university student's faculty and year, both optional (they move up a year by themselves)
export async function setStudy(fd) {
  const { sb, user, profile } = await requireStudent();
  const { data: u } = profile.university_id ? await sb.from('universities').select('kind').eq('id', profile.university_id).maybeSingle() : { data: null };
  if (u?.kind === 'uni') {
    // the faculty decides which courses the student sees, so once it is set only the academy changes it
    const asked = String(fd.get('faculty') || '').slice(0, 20);
    const faculty = profile.faculty || ((await isFaculty(asked)) ? asked : null);
    const y = String(fd.get('study_year') || '');
    const study_year = ['1', '2', '3', '4'].includes(y) || (y === 'p' && faculty === 'eng') ? y : null;
    await sb.from('profiles').update({ faculty, study_year }).eq('id', user.id);
  } else if (u?.kind === 'school' && !profile.study_year) {
    // older school accounts that never chose a grade
    const y = String(fd.get('study_year') || '');
    if (['sec1', 'sec2', 'sec3'].includes(y)) await sb.from('profiles').update({ study_year: y }).eq('id', user.id);
  }
  revalidatePath('/subjects');
  revalidatePath('/dashboard');
  redirect('/dashboard');
}

const clip = (v, n) => String(v || '').trim().slice(0, n);

// The student's own details. The database also refuses role, ban, email and phone changes (see protect_profile).
export async function updateProfile(_p, fd) {
  const { t } = await getT();
  const { sb, user, profile } = await requireStudent();
  const full_name = clip(fd.get('full_name'), 80);
  if (full_name.length < 3) return { error: t('Please enter your full name.', 'برجاء إدخال الاسم بالكامل.') };
  const patch = { full_name, city: clip(fd.get('city'), 60) || null, school_name: clip(fd.get('school_name'), 120) || null };
  if (!profile.phone) {
    const phone = normPhone(fd.get('phone'));
    if (phone) {
      if (!okPhone(phone)) return { error: t('Please enter a valid 11-digit mobile number starting with 01.', 'برجاء إدخال رقم هاتف صحيح من 11 رقمًا يبدأ بـ 01.') };
      // only another real student account counts (team and test accounts never block a student)
      const { data: used } = await supabaseAdmin().from('profiles').select('id').eq('phone', phone).eq('role', 'student').eq('is_test', false).neq('id', user.id).limit(1);
      if (used?.length) return { error: t('This mobile number is already linked to another account.', 'هذا الرقم مسجل بحساب آخر بالفعل.') };
      patch.phone = phone;
    }
  }
  if (fd.has('whatsapp')) {
    const wa = normWhats(fd.get('whatsapp'));
    if (!okWhats(wa)) return { error: t('Please check the WhatsApp number: an Egyptian mobile (11 digits), or a number from another country starting with +.', 'برجاء مراجعة رقم واتساب: رقم مصري من 11 رقمًا، أو رقم من دولة أخرى يبدأ بـ +.') };
    patch.whatsapp = wa && wa !== (patch.phone || profile.phone) ? wa : null;
  }
  const { data: uni } = profile.university_id ? await sb.from('universities').select('kind, name, short').eq('id', profile.university_id).maybeSingle() : { data: null };
  // the MUST university ID: written once by the student, then only the academy changes it
  if (fd.has('must_id') && !profile.must_id && uni?.kind === 'uni' && isMust(uni)) {
    const mid = normMustId(fd.get('must_id'));
    if (!okMustId(mid)) return { error: t('Please enter your university ID (numbers only).', 'برجاء إدخال الرقم الجامعي (أرقام فقط).') };
    const { data: usedId } = await supabaseAdmin().from('profiles').select('id').eq('must_id', mid).eq('is_test', false).neq('id', user.id).limit(1);
    if (usedId?.length) return { error: t('This university ID is already linked to another account. Please contact the academy if it is yours.', 'هذا الرقم الجامعي مسجل بحساب آخر. برجاء التواصل مع الأكاديمية إذا كان رقمك.') };
    patch.must_id = mid;
  }
  if (fd.has('guardian_phone')) {
    const gp = normPhone(fd.get('guardian_phone'));
    if (gp && !okPhone(gp)) return { error: t('Please enter a valid parent or guardian mobile number.', 'برجاء إدخال رقم هاتف صحيح لولي الأمر.') };
    if ((uni?.kind === 'school' || uni?.kind === 'prep') && profile.role === 'student' && !gp) return { error: t('A parent or guardian mobile number is required.', 'رقم هاتف ولي الأمر مطلوب.') };
    patch.guardian_phone = gp || null;
    patch.guardian_name = clip(fd.get('guardian_name'), 80) || null;
  }
  const { error } = await sb.from('profiles').update(patch).eq('id', user.id);
  if (error) return { error: t('Your changes could not be saved. Please try again.', 'تعذر حفظ التعديلات، برجاء المحاولة مرة أخرى.') };
  revalidatePath('/account');
  revalidatePath('/dashboard');
  return { ok: t('Your profile has been saved.', 'تم حفظ ملفك الشخصي.') };
}

// Saves the photo the browser has just uploaded to the student's own folder, and removes the previous one.
export async function setAvatar(path) {
  const { t } = await getT();
  const { sb, user, profile } = await requireStudent();
  const p = String(path || '');
  if (p && (!p.startsWith(user.id + '/') || p.includes('..') || p.length > 200)) return { error: t('This photo cannot be used.', 'لا يمكن استخدام هذه الصورة.') };
  const { error } = await sb.from('profiles').update({ avatar_path: p || null }).eq('id', user.id);
  if (error) return { error: t('The photo could not be saved. Please try again.', 'تعذر حفظ الصورة، برجاء المحاولة مرة أخرى.') };
  if (profile.avatar_path && profile.avatar_path !== p) await supabaseAdmin().storage.from('avatars').remove([profile.avatar_path]);
  revalidatePath('/account');
  revalidatePath('/dashboard');
  return { ok: p ? t('Your photo has been updated.', 'تم تحديث صورتك.') : t('Your photo has been removed.', 'تم حذف صورتك.') };
}

// kept for older links: the name form now lives inside the profile form
export async function updateName(_p, fd) {
  const { t } = await getT();
  const { sb, user } = await requireStudent();
  const full_name = clip(fd.get('full_name'), 80);
  if (full_name.length < 3) return { error: t('Please enter your full name.', 'برجاء إدخال الاسم بالكامل.') };
  await sb.from('profiles').update({ full_name }).eq('id', user.id);
  revalidatePath('/account');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// Starts a Paymob payment. The subscription is created ONLY by the webhook after Paymob confirms.
export async function startPayment(fd) {
  const { user, profile } = await requireStudent();
  const subjectId = String(fd.get('subject_id') || '');
  if (!paymobEnabled()) redirect(`/subjects/${subjectId}`);
  const plan = fd.get('plan') === 'term' ? 'term' : 'month';
  const ad = supabaseAdmin();
  const { data: s } = await ad.from('subjects').select('*').eq('id', subjectId).eq('published', true).single();
  if (!s) redirect('/subjects');
  const amount = plan === 'term' ? termPrice(s) : Number(s.month_price);
  if (!(amount > 0)) redirect(`/subjects/${subjectId}?pay=free`);
  const reference = `BA-${crypto.randomUUID()}`;
  const { data: pay, error } = await ad.from('payments').insert({
    student_id: user.id, subject_id: s.id, plan, amount, special_reference: reference,
  }).select('id').single();
  if (error) redirect(`/subjects/${subjectId}?pay=error`);
  let url;
  try {
    const r = await createIntention({
      amountEGP: amount,
      itemName: `${s.name} - ${plan === 'term' ? 'Term' : 'Month'}`,
      reference,
      customer: { name: profile.full_name, phone: profile.phone, email: profile.email },
    });
    await ad.from('payments').update({ paymob_order_id: String(r.orderId || '') }).eq('id', pay.id);
    url = r.checkoutUrl;
  } catch (e) {
    console.error(e);
    await ad.from('payments').update({ status: 'failed' }).eq('id', pay.id);
    redirect(`/subjects/${subjectId}?pay=error`);
  }
  redirect(url);
}

// Student says "I paid" by Vodafone Cash / InstaPay. The amount is worked out here, never taken from the form.
// Nothing opens until the subject's teacher approves the request in the dashboard.
export async function requestManualPayment(_p, fd) {
  const { user } = await requireStudent();
  if (!paymentsEnabled()) return { error: 'Online payment is not available.' };
  const subjectId = String(fd.get('subject_id') || '');
  const plan = fd.get('plan') === 'term' ? 'term' : 'month';
  const sender = String(fd.get('sender') || '').trim().slice(0, 60);
  const receipt = String(fd.get('receipt_path') || '') || null;
  if (sender.length < 3) return { error: 'Please enter the number or name the transfer was sent from.' };
  if (receipt && (!receipt.startsWith(user.id + '/') || receipt.includes('..'))) return { error: 'This image cannot be used.' };
  const ad = supabaseAdmin();
  const { data: s } = await ad.from('subjects').select('*').eq('id', subjectId).eq('published', true).single();
  if (!s) return { error: 'This course could not be found.' };
  const { data: ps } = await ad.from('pay_settings').select('teacher_id').eq('teacher_id', s.teacher_id).maybeSingle();
  if (!ps) return { error: 'Payment details have not been set for this course yet.' };
  const { data: waiting } = await ad.from('payments').select('id').eq('student_id', user.id).eq('subject_id', s.id)
    .eq('method', 'manual').eq('status', 'pending').limit(1);
  if (waiting?.length) return { error: 'You already have a request awaiting approval.' };
  const amount = plan === 'term' ? termPrice(s) : Number(s.month_price);
  if (!(amount > 0)) return { error: 'This course is free.' };
  const { error } = await ad.from('payments').insert({
    student_id: user.id, subject_id: s.id, plan, amount, method: 'manual', sender, receipt_path: receipt,
    special_reference: `BA-M-${crypto.randomUUID()}`,
  });
  if (error) return { error: 'Your request could not be sent. Please try again.' };
  revalidatePath(`/subjects/${s.id}`);
  return { ok: 'Your request has been received. The course will open once the transfer is confirmed.' };
}

// questions are chats now (app/actions/chat.js); this old entry point only says so
export async function createQuestion() {
  return { error: 'Questions are now chats. Please start a new chat from the Questions page.' };
}

// The welcome card with the student code was closed: it never shows again.
export async function codeSeen() {
  const { sb, user } = await requireStudent();
  await sb.rpc('mark_code_seen');
  revalidatePath('/', 'layout');
  return { ok: !!user };
}
