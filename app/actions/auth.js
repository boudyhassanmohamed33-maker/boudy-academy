'use server';
import { redirect } from 'next/navigation';
import { supabaseServer } from '@/lib/supabase/server';
import { supabaseAdmin } from '@/lib/supabase/admin';

import { siteUrl as site } from '@/lib/site';
export async function normPhone(p) {
  let d = String(p || '').replace(/[^\d]/g, '');
  if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  return d;
}
const okPhone = (d) => /^01[0125]\d{8}$/.test(d);

export async function signUp(_prev, fd) {
  const full_name = String(fd.get('full_name') || '').trim();
  const phone = await normPhone(fd.get('phone'));
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  if (full_name.length < 3) return { error: 'اكتب اسمك بالكامل.' };
  if (!okPhone(phone)) return { error: 'رقم الموبايل لازم يكون 11 رقم ويبدأ بـ01.' };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'اكتب إيميل صحيح، هتحتاجه لو نسيت كلمة السر.' };
  if (password.length < 8) return { error: 'كلمة السر لازم تكون 8 حروف أو أرقام على الأقل.' };
  const { data: used } = await supabaseAdmin().from('profiles').select('id').eq('phone', phone).maybeSingle();
  if (used) return { error: 'الرقم ده عليه حساب بالفعل. جرّب تسجيل الدخول.' };
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: { full_name, phone }, emailRedirectTo: `${site()}/auth/callback?next=/universities` },
  });
  if (error) return { error: error.message.includes('registered') ? 'الإيميل ده عليه حساب بالفعل.' : 'حصلت مشكلة في عمل الحساب، جرّب تاني.' };
  if (!data.session) return { ok: 'بعتنالك رسالة على الإيميل. افتحها ودوس على اللينك علشان تفعّل حسابك.' };
  redirect('/universities');
}

export async function signIn(_prev, fd) {
  const id = String(fd.get('id') || '').trim();
  const password = String(fd.get('password') || '');
  let email = id.toLowerCase();
  if (!id.includes('@')) {
    const { data } = await supabaseAdmin().from('profiles').select('email').eq('phone', await normPhone(id)).maybeSingle();
    if (!data?.email) return { error: 'الرقم أو كلمة السر مش صح.' };
    email = data.email;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message.toLowerCase().includes('confirm') ? 'لسه ما فعّلتش الحساب من رسالة الإيميل.' : 'الرقم أو كلمة السر مش صح.' };
  const { data: prof } = await sb.from('profiles').select('role, blocked, university_id').eq('id', data.user.id).single();
  if (!prof || prof.blocked) {
    await sb.auth.signOut();
    return { error: 'الحساب ده موقوف. كلّم إدارة الأكاديمية.' };
  }
  if (prof.role !== 'student') redirect('/staff');
  redirect(prof.university_id ? '/subjects' : '/universities');
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/');
}

export async function forgotPassword(_prev, fd) {
  const email = String(fd.get('email') || '').trim().toLowerCase();
  if (!email.includes('@')) return { error: 'اكتب الإيميل اللي عملت بيه الحساب.' };
  const sb = await supabaseServer();
  await sb.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/auth/callback?next=/account/password` });
  return { ok: 'لو الإيميل ده عليه حساب، هيوصلك لينك تغيّر بيه كلمة السر.' };
}

export async function setNewPassword(_prev, fd) {
  const password = String(fd.get('password') || '');
  if (password.length < 8) return { error: 'كلمة السر لازم تكون 8 على الأقل.' };
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: 'اللينك انتهى، اطلب لينك جديد.' };
  return { ok: 'اتغيّرت كلمة السر.' };
}
