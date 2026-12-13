'use server';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

import { cookies } from 'next/headers';
import { siteUrl as site } from '@/lib/site';
import { LANG_COOKIE, normLang, pick } from '@/lib/i18n';
import { homeFor } from '@/lib/roles';
export async function normPhone(p) {
  let d = String(p || '').replace(/[^\d]/g, '');
  if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  return d;
}
const okPhone = (d) => /^01[0125]\d{8}$/.test(d);

const langNow = async () => normLang((await cookies()).get(LANG_COOKIE)?.value);
const SEC = { sec1: 'Grade 1', sec2: 'Grade 2', sec3: 'Grade 3' };

// A photo sent with the sign-up form: JPEG or PNG only, at most 2 MB
function photoKind(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  return null;
}

export async function signUp(_prev, fd) {
  const lang = await langNow();
  const t = pick(lang);
  const full_name = String(fd.get('full_name') || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  const phone = await normPhone(fd.get('phone'));
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  const confirm = String(fd.get('confirm') ?? password);
  const track = ['school', 'prep', 'uni'].includes(fd.get('track')) ? fd.get('track') : '';
  const city = String(fd.get('city') || '').trim().slice(0, 60);
  const guardian_name = String(fd.get('guardian_name') || '').trim().slice(0, 80);
  const guardian_phone = await normPhone(fd.get('guardian_phone'));
  if (full_name.length < 3) return { error: t('Please enter your full name.', 'برجاء إدخال الاسم بالكامل.') };
  if (!track) return { error: t('Please choose Thanaweya Amma, 3rd preparatory or university.', 'برجاء اختيار الثانوية العامة أو الثالث الإعدادي أو الجامعة.') };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: t('Please enter a valid email address.', 'برجاء إدخال بريد إلكتروني صحيح.') };
  if (!okPhone(phone)) return { error: t('Please enter a valid 11-digit mobile number starting with 01.', 'برجاء إدخال رقم هاتف صحيح من 11 رقمًا يبدأ بـ 01.') };
  if (password.length < 8) return { error: t('The password must be at least 8 characters.', 'يجب ألا تقل كلمة المرور عن 8 أحرف.') };
  if (confirm !== password) return { error: t('The two passwords do not match.', 'كلمتا المرور غير متطابقتين.') };
  if (!fd.get('consent')) return { error: t('Please tick the box to agree that the academy may contact you.', 'برجاء الموافقة على تواصل الأكاديمية معك.') };
  const ad = supabaseAdmin();
  let university_id = null, school_name = '', grade = '', study_year = '', faculty = '';
  if (track === 'school' || track === 'prep') {
    if (track === 'school') {
      study_year = SEC[fd.get('study_year')] ? String(fd.get('study_year')) : '';
      if (!study_year) return { error: t('Please choose your grade.', 'برجاء اختيار الصف الدراسي.') };
      grade = SEC[study_year];
    } else { study_year = 'prep3'; grade = 'Prep 3'; }
    school_name = String(fd.get('school_name') || '').trim().slice(0, 120);
    if (!okPhone(guardian_phone)) return { error: t('A valid parent or guardian mobile number is required.', 'رقم هاتف ولي الأمر مطلوب، برجاء إدخال رقم صحيح.') };
    if (guardian_phone === phone) return { error: t('The parent or guardian number must be different from your own number.', 'يجب أن يختلف رقم ولي الأمر عن رقم الطالب.') };
    const { data: sc } = await ad.from('universities').select('id').eq('kind', track).order('position').limit(1).maybeSingle();
    if (!sc) return { error: t('This track is not open yet. Please contact the academy.', 'هذا المسار غير متاح بعد، برجاء التواصل مع الأكاديمية.') };
    university_id = sc.id;
  } else {
    const uni = String(fd.get('university_id') || '');
    const { data: u } = uni ? await ad.from('universities').select('id').eq('id', uni).eq('kind', 'uni').maybeSingle() : { data: null };
    if (!u) return { error: t('Please choose your university.', 'برجاء اختيار الجامعة.') };
    university_id = u.id;
    faculty = ['cs', 'science', 'eng'].includes(fd.get('faculty')) ? String(fd.get('faculty')) : '';
    // faculty and year are optional; the preparatory year exists only in engineering
    study_year = String(fd.get('study_year') || '');
    if (!(['1', '2', '3', '4'].includes(study_year) || (study_year === 'p' && faculty === 'eng'))) study_year = '';
  }
  // optional photo: checked before the account is made
  let photo = null;
  const f = fd.get('photo');
  if (f && typeof f === 'object' && f.size > 0) {
    if (f.size > 2 * 1024 * 1024) return { error: t('The photo is too large. Please choose a smaller one.', 'حجم الصورة كبير، برجاء اختيار صورة أصغر.') };
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = photoKind(buf);
    if (!kind) return { error: t('The photo must be a JPEG or PNG image.', 'يجب أن تكون الصورة بصيغة JPEG أو PNG.') };
    photo = { buf, kind };
  }
  const { data: used } = await ad.from('profiles').select('id').eq('phone', phone).maybeSingle();
  if (used) return { error: t('An account with this mobile number already exists. Please sign in.', 'يوجد حساب مسجل بهذا الرقم بالفعل، برجاء تسجيل الدخول.') };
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
  if (error) return { error: error.message.includes('registered') ? t('An account with this email already exists.', 'يوجد حساب مسجل بهذا البريد الإلكتروني بالفعل.') : t('The account could not be created. Please try again.', 'تعذر إنشاء الحساب، برجاء المحاولة مرة أخرى.') };
  if (photo && data?.user?.id) {
    const path = `${data.user.id}/${crypto.randomUUID()}.${photo.kind}`;
    const up = await ad.storage.from('avatars').upload(path, photo.buf, { contentType: photo.kind === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
    if (!up.error) await ad.from('profiles').update({ avatar_path: path }).eq('id', data.user.id);
  }
  if (!data.session) return { ok: t('We have sent you an email. Please open it and follow the link to activate your account.', 'أرسلنا إليك رسالة على بريدك الإلكتروني، برجاء فتحها والضغط على الرابط لتفعيل حسابك.') };
  redirect('/dashboard');
}

export async function signIn(_prev, fd) {
  const t = pick(await langNow());
  const id = String(fd.get('id') || '').trim();
  const password = String(fd.get('password') || '');
  let email = id.toLowerCase();
  if (!id.includes('@')) {
    const { data } = await supabaseAdmin().from('profiles').select('email').eq('phone', await normPhone(id)).maybeSingle();
    if (!data?.email) return { error: t('The mobile number or password is incorrect.', 'رقم الهاتف أو كلمة المرور غير صحيحة.') };
    email = data.email;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    const m = error.message.toLowerCase();
    if (m.includes('banned')) return { error: t('This account is not active. Please contact the academy.', 'هذا الحساب غير مفعل، برجاء التواصل مع الأكاديمية.') };
    return { error: m.includes('confirm') ? t('Please activate your account from the email we sent you.', 'برجاء تفعيل حسابك من الرسالة التي أرسلناها إلى بريدك الإلكتروني.') : t('The login details are incorrect.', 'بيانات الدخول غير صحيحة.') };
  }
  const { data: prof } = await sb.from('profiles').select('role, blocked, lang').eq('id', data.user.id).single();
  if (!prof || prof.blocked) {
    await sb.auth.signOut();
    return { error: t('This account has been suspended. Please contact the academy.', 'تم إيقاف هذا الحساب، برجاء التواصل مع الأكاديمية.') };
  }
  // the language saved on the profile follows the student to this device
  if (prof.role === 'student' && prof.lang) (await cookies()).set(LANG_COOKIE, normLang(prof.lang), { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  redirect(homeFor(prof));
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/');
}

export async function forgotPassword(_prev, fd) {
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const t = pick(await langNow());
  if (!email.includes('@')) return { error: t('Please enter the email address you registered with.', 'برجاء إدخال البريد الإلكتروني المسجل به.') };
  const sb = await supabaseServer();
  await sb.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/auth/callback?next=/account/password` });
  return { ok: t('If an account exists for this email, a reset link has been sent.', 'إذا كان هناك حساب بهذا البريد، فقد أرسلنا إليه رابطًا لتغيير كلمة المرور.') };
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
