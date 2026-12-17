'use server';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

import { cookies } from 'next/headers';
import { siteUrl as site } from '@/lib/site';
import { LANG_COOKIE, normLang, pick } from '@/lib/i18n';
import { homeFor } from '@/lib/roles';
import { normPhone, okPhone, okEmail, normWhats, okWhats, normMustId, okMustId } from '@/lib/phone';
import { isMust } from '@/lib/tracks';
import { after } from 'next/server';
import { pushTo } from '@/lib/push';
import { isFaculty } from '@/lib/faculties';

const langNow = async () => normLang((await cookies()).get(LANG_COOKIE)?.value);
const SEC = { sec1: 'Grade 1', sec2: 'Grade 2', sec3: 'Grade 3' };

// A photo sent with the sign-up form: JPEG or PNG only, at most 2 MB
function photoKind(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  return null;
}

// Sign-up. Every error says which field it is about (field), so the form can show it right there and keep
// everything the student typed. A mobile number is "taken" only by another real STUDENT account: team
// accounts (admin, teachers, assistants...) and test accounts never block a student from registering.
export async function signUp(_prev, fd) {
  const lang = await langNow();
  const t = pick(lang);
  const bad = (field, en, ar, extra) => ({ error: t(en, ar), field, ...extra });
  const full_name = String(fd.get('full_name') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const phone = normPhone(fd.get('phone'));
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  const confirm = String(fd.get('confirm') ?? password);
  const track = ['school', 'prep', 'uni'].includes(fd.get('track')) ? fd.get('track') : '';
  const city = String(fd.get('city') || '').trim().slice(0, 60);
  const guardian_name = String(fd.get('guardian_name') || '').trim().slice(0, 80);
  const guardian_phone = normPhone(fd.get('guardian_phone'));
  const whatsapp = normWhats(fd.get('whatsapp'));
  if (!track) return bad('track', 'Please choose Thanaweya Amma, 3rd preparatory or university.', 'برجاء اختيار الثانوية العامة أو الثالث الإعدادي أو الجامعة.');
  if (full_name.length < 3) return bad('full_name', 'Please enter your full name.', 'برجاء إدخال الاسم بالكامل.');
  if (!okEmail(email)) return bad('email', 'Please enter a valid email address, for example name@gmail.com.', 'برجاء إدخال بريد إلكتروني صحيح، مثل name@gmail.com.');
  if (!okPhone(phone)) return bad('phone', 'Please enter an 11-digit mobile number starting with 010, 011, 012 or 015.', 'برجاء إدخال رقم هاتف من 11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015.');
  if (!okWhats(whatsapp)) return bad('whatsapp', 'Please check the WhatsApp number: an Egyptian mobile (11 digits), or a number from another country starting with +.', 'برجاء مراجعة رقم واتساب: رقم مصري من 11 رقمًا، أو رقم من دولة أخرى يبدأ بـ +.');
  if (password.length < 8) return bad('password', 'The password must be at least 8 characters.', 'يجب ألا تقل كلمة المرور عن 8 أحرف.');
  if (confirm !== password) return bad('confirm', 'The two passwords do not match.', 'كلمتا المرور غير متطابقتين.');
  const ad = supabaseAdmin();
  let university_id = null, school_name = '', grade = '', study_year = '', faculty = '', must_id = '';
  if (track === 'school' || track === 'prep') {
    if (track === 'school') {
      study_year = SEC[fd.get('study_year')] ? String(fd.get('study_year')) : '';
      if (!study_year) return bad('study_year', 'Please choose your grade.', 'برجاء اختيار الصف الدراسي.');
      grade = SEC[study_year];
    } else { study_year = 'prep3'; grade = 'Prep 3'; }
    school_name = String(fd.get('school_name') || '').trim().slice(0, 120);
    if (!okPhone(guardian_phone)) return bad('guardian_phone', 'A valid parent or guardian mobile number is required.', 'رقم هاتف ولي الأمر مطلوب، برجاء إدخال رقم صحيح.');
    if (guardian_phone === phone) return bad('guardian_phone', 'The parent or guardian number must be different from your own number.', 'يجب أن يختلف رقم ولي الأمر عن رقم الطالب.');
    const { data: sc } = await ad.from('universities').select('id').eq('kind', track).order('position').limit(1).maybeSingle();
    if (!sc) return bad('track', 'This track is not open yet. Please contact the academy.', 'هذا المسار غير متاح بعد، برجاء التواصل مع الأكاديمية.');
    university_id = sc.id;
  } else {
    const uni = String(fd.get('university_id') || '');
    const { data: u } = uni ? await ad.from('universities').select('id, name, short').eq('id', uni).eq('kind', 'uni').maybeSingle() : { data: null };
    if (!u) return bad('university_id', 'Please choose your university.', 'برجاء اختيار الجامعة.');
    university_id = u.id;
    // MUST students must give their university ID (digits only)
    if (isMust(u)) {
      must_id = normMustId(fd.get('must_id'));
      if (!okMustId(must_id)) return bad('must_id', 'Please enter your university ID (numbers only).', 'برجاء إدخال الرقم الجامعي (أرقام فقط).');
      const { data: usedId } = await ad.from('profiles').select('id').eq('must_id', must_id).eq('is_test', false).limit(1);
      if (usedId?.length) return bad('must_id', 'This university ID is already linked to another account. Please contact the academy if it is yours.', 'هذا الرقم الجامعي مسجل بحساب آخر. برجاء التواصل مع الأكاديمية إذا كان رقمك.');
    }
    faculty = String(fd.get('faculty') || '').slice(0, 20);
    if (!(await isFaculty(faculty))) return bad('faculty', 'Please choose your faculty.', 'برجاء اختيار الكلية.');
    // the year is optional; the preparatory year exists only in engineering
    study_year = String(fd.get('study_year') || '');
    if (!(['1', '2', '3', '4'].includes(study_year) || (study_year === 'p' && faculty === 'eng'))) study_year = '';
  }
  if (!fd.get('consent')) return bad('consent', 'Please tick the box to agree that the academy may contact you.', 'برجاء الموافقة على تواصل الأكاديمية معك.');
  // optional photo: checked before the account is made
  let photo = null;
  const f = fd.get('photo');
  if (f && typeof f === 'object' && f.size > 0) {
    if (f.size > 2 * 1024 * 1024) return bad('photo', 'The photo is too large. Please choose a smaller one.', 'حجم الصورة كبير، برجاء اختيار صورة أصغر.');
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = photoKind(buf);
    if (!kind) return bad('photo', 'The photo must be a JPEG or PNG image.', 'يجب أن تكون الصورة بصيغة JPEG أو PNG.');
    photo = { buf, kind };
  }
  // already registered? the email (any account), then the mobile number (real student accounts only)
  const [{ data: byEmail }, { data: byPhone }] = await Promise.all([
    ad.from('profiles').select('id').eq('email', email).limit(1),
    ad.from('profiles').select('id').eq('phone', phone).eq('role', 'student').eq('is_test', false).limit(1),
  ]);
  if (byEmail?.length) return bad('email', 'This email already has an account. Sign in, or reset your password if you forgot it.', 'هذا البريد مسجل بحساب بالفعل. سجّل الدخول، أو استعد كلمة المرور إذا نسيتها.', { taken: 'email' });
  if (byPhone?.length) return bad('phone', 'A student account already uses this mobile number. Sign in, or reset your password if you forgot it.', 'رقم الهاتف هذا مسجل بحساب طالب بالفعل. سجّل الدخول، أو استعد كلمة المرور إذا نسيتها.', { taken: 'phone' });
  const sb = await supabaseServer();
  const ref = (await cookies()).get('ba_ref')?.value || '';
  const meta = { full_name, phone, university_id, city, school_name, lang, study_year };
  if (faculty) meta.faculty = faculty;
  if (/^[A-Z0-9]{3,16}$/.test(ref)) meta.ref_code = ref;
  if (track !== 'uni') Object.assign(meta, { guardian_phone, guardian_name, grade });
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: meta, emailRedirectTo: `${site()}/auth/callback?next=/dashboard` },
  });
  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('registered') || m.includes('already')) return bad('email', 'This email already has an account. Sign in, or reset your password if you forgot it.', 'هذا البريد مسجل بحساب بالفعل. سجّل الدخول، أو استعد كلمة المرور إذا نسيتها.', { taken: 'email' });
    if (m.includes('rate limit') || m.includes('too many') || error.status === 429) return bad('', 'Many people are signing up right now. Please wait a minute and press the button again; everything you typed is still here.', 'يوجد ضغط على التسجيل الآن. انتظر دقيقة ثم اضغط الزر مرة أخرى، وكل ما كتبته ما زال موجودًا.');
    if (m.includes('password')) return bad('password', 'Please choose a stronger password (letters and numbers, at least 8).', 'برجاء اختيار كلمة مرور أقوى (حروف وأرقام، 8 على الأقل).');
    if (m.includes('email')) return bad('email', 'Please check your email address.', 'برجاء مراجعة البريد الإلكتروني.');
    return bad('', 'The account could not be created just now. Please press the button again; everything you typed is still here.', 'تعذر إنشاء الحساب الآن. اضغط الزر مرة أخرى، وكل ما كتبته ما زال موجودًا.');
  }
  // the WhatsApp number (only when it differs from the mobile number) and the MUST university ID
  const extra = {};
  if (whatsapp && whatsapp !== phone) extra.whatsapp = whatsapp;
  if (must_id) extra.must_id = must_id;
  if (Object.keys(extra).length && data?.user?.id) {
    try { await ad.from('profiles').update(extra).eq('id', data.user.id); } catch { /* never stops a sign-up; the profile page asks again */ }
  }
  // the admin gets a notification with the new student's email
  if (data?.user?.id) {
    const sid = data.user.id;
    after(async () => {
      try {
        const { data: boss } = await ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5);
        await pushTo((boss || []).map((b) => b.id), { title: 'طالب جديد · New student', body: `${full_name} · ${email}`, url: `/staff/students/${sid}`, tag: `new-student-${sid}` });
      } catch { /* a notification never stops a sign-up */ }
    });
  }
  if (photo && data?.user?.id) {
    const path = `${data.user.id}/${crypto.randomUUID()}.${photo.kind}`;
    const up = await ad.storage.from('avatars').upload(path, photo.buf, { contentType: photo.kind === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
    if (!up.error) await ad.from('profiles').update({ avatar_path: path }).eq('id', data.user.id);
  }
  // a promo code for this new student (one set for their email / number, or a random one) - shown on their dashboard
  if (data?.user?.id) {
    try { await ad.rpc('offer_promo', { p_student: data.user.id }); } catch { /* a promo never stops a sign-up */ }
  }
  if (!data.session) return { ok: t('We have sent you an email. Please open it and follow the link to activate your account.', 'أرسلنا إليك رسالة على بريدك الإلكتروني، برجاء فتحها والضغط على الرابط لتفعيل حسابك.'), email };
  // the dashboard opens with the welcome celebration and the student code
  return { done: true, to: '/dashboard' };
}

// The emails behind a mobile number, real students first (a team member may share a number with a student).
async function emailsForPhone(phone) {
  const { data } = await supabaseAdmin().from('profiles').select('email, role, is_test').eq('phone', phone).not('email', 'is', null).limit(6);
  const rank = (p) => (p.role === 'student' && !p.is_test ? 0 : p.is_test ? 2 : 1);
  return [...new Set((data || []).sort((a, b) => rank(a) - rank(b)).map((p) => String(p.email).toLowerCase()))];
}

export async function signIn(_prev, fd) {
  const t = pick(await langNow());
  const id = String(fd.get('id') || '').trim();
  const password = String(fd.get('password') || '');
  if (!id) return { error: t('Please enter your mobile number or email.', 'برجاء إدخال رقم الهاتف أو البريد الإلكتروني.'), field: 'id' };
  if (!password) return { error: t('Please enter your password.', 'برجاء إدخال كلمة المرور.'), field: 'password' };
  let emails = [id.toLowerCase()];
  if (!id.includes('@')) {
    const phone = normPhone(id);
    if (!okPhone(phone)) return { error: t('Please enter your 11-digit mobile number (01...) or your email.', 'برجاء إدخال رقم الهاتف من 11 رقمًا (01...) أو البريد الإلكتروني.'), field: 'id' };
    emails = await emailsForPhone(phone);
    if (!emails.length) return { error: t('The mobile number or password is incorrect.', 'رقم الهاتف أو كلمة المرور غير صحيحة.'), field: 'password' };
  }
  const sb = await supabaseServer();
  let data = null, error = null;
  for (const email of emails.slice(0, 3)) {
    ({ data, error } = await sb.auth.signInWithPassword({ email, password }));
    if (!error) break;
    const m = String(error.message || '').toLowerCase();
    if (m.includes('confirm') || m.includes('banned') || m.includes('rate')) break;
  }
  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('banned')) return { error: t('This account is not active. Please contact the academy.', 'هذا الحساب غير مفعل، برجاء التواصل مع الأكاديمية.') };
    if (m.includes('rate') || error.status === 429) return { error: t('Too many tries. Please wait a minute and try again.', 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.') };
    return { error: m.includes('confirm') ? t('Please activate your account from the email we sent you.', 'برجاء تفعيل حسابك من الرسالة التي أرسلناها إلى بريدك الإلكتروني.') : t('The login details are incorrect.', 'بيانات الدخول غير صحيحة.'), field: 'password' };
  }
  const { data: prof } = await sb.from('profiles').select('role, blocked, lang').eq('id', data.user.id).single();
  if (!prof || prof.blocked) {
    await sb.auth.signOut();
    return { error: t('This account has been suspended. Please contact the academy.', 'تم إيقاف هذا الحساب، برجاء التواصل مع الأكاديمية.') };
  }
  // the language saved on the profile follows the student to this device
  if (prof.role === 'student' && prof.lang) (await cookies()).set(LANG_COOKIE, normLang(prof.lang), { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  // a short welcome (confetti and a tone) on the student's home page, once, right after signing in
  if (prof.role === 'student') (await cookies()).set('ba-hi', '1', { path: '/', maxAge: 120, sameSite: 'lax' });
  redirect(homeFor(prof));
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/');
}

// Reset by email or by mobile number. The answer is the same whether or not an account exists.
export async function forgotPassword(_prev, fd) {
  const id = String(fd.get('email') || '').trim();
  const t = pick(await langNow());
  let email = id.toLowerCase();
  if (!id.includes('@')) {
    const phone = normPhone(id);
    if (!okPhone(phone)) return { error: t('Please enter the email or the mobile number you registered with.', 'برجاء إدخال البريد الإلكتروني أو رقم الهاتف الذي سجلت به.') };
    email = (await emailsForPhone(phone))[0] || '';
  } else if (!okEmail(email)) return { error: t('Please check the email address.', 'برجاء مراجعة البريد الإلكتروني.') };
  if (email) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/auth/callback?next=/account/password` });
    if (error && (String(error.message).toLowerCase().includes('rate') || error.status === 429)) return { error: t('A link was sent a moment ago. Please wait a minute before asking again.', 'تم إرسال رابط منذ لحظات. انتظر دقيقة قبل الطلب مرة أخرى.') };
  }
  return { ok: t('If an account exists, a reset link is on its way to its email. Check the Spam folder too.', 'إذا كان هناك حساب بهذه البيانات، فسيصل رابط تغيير كلمة المرور إلى البريد المسجل. تحقق أيضًا من مجلد Spam.') };
}

export async function setNewPassword(_prev, fd) {
  const t = pick(await langNow());
  const password = String(fd.get('password') || '');
  if (password.length < 8) return { error: t('The password must be at least 8 characters.', 'يجب ألا تقل كلمة المرور عن 8 أحرف.') };
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: t('This link has expired. Please request a new one.', 'انتهت صلاحية هذا الرابط، برجاء طلب رابط جديد.') };
  return { ok: t('Your password has been updated.', 'تم تغيير كلمة المرور.') };
}
