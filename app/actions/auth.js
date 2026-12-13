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
  const full_name = String(fd.get('full_name') || '').trim().slice(0, 80);
  const phone = await normPhone(fd.get('phone'));
  const email = String(fd.get('email') || '').trim().toLowerCase();
  const password = String(fd.get('password') || '');
  const track = fd.get('track') === 'school' ? 'school' : fd.get('track') === 'uni' ? 'uni' : '';
  const guardian_name = String(fd.get('guardian_name') || '').trim().slice(0, 80);
  const guardian_phone = await normPhone(fd.get('guardian_phone'));
  if (full_name.length < 3) return { error: 'Please enter your full name.' };
  if (!okPhone(phone)) return { error: 'Please enter a valid 11-digit mobile number starting with 01.' };
  if (!/^\S+@\S+\.\S+$/.test(email)) return { error: 'Please enter a valid email address.' };
  if (password.length < 8) return { error: 'The password must be at least 8 characters.' };
  if (!track) return { error: 'Please choose Thanaweya Amma or Universities.' };
  const ad = supabaseAdmin();
  let university_id = null;
  if (track === 'school') {
    if (!okPhone(guardian_phone)) return { error: "A valid parent or guardian mobile number is required for Thanaweya Amma." };
    if (guardian_phone === phone) return { error: "The parent or guardian number must be different from your own number." };
    const { data: sc } = await ad.from('universities').select('id').eq('kind', 'school').maybeSingle();
    university_id = sc?.id || null;
  } else {
    const uni = String(fd.get('university_id') || '');
    const { data: u } = uni ? await ad.from('universities').select('id').eq('id', uni).eq('kind', 'uni').maybeSingle() : { data: null };
    if (!u) return { error: 'Please choose your university.' };
    university_id = u.id;
  }
  const { data: used } = await ad.from('profiles').select('id').eq('phone', phone).maybeSingle();
  if (used) return { error: 'An account with this mobile number already exists. Please sign in.' };
  const sb = await supabaseServer();
  const meta = { full_name, phone, university_id };
  if (track === 'school') Object.assign(meta, { guardian_phone, guardian_name });
  const { data, error } = await sb.auth.signUp({
    email, password,
    options: { data: meta, emailRedirectTo: `${site()}/auth/callback?next=/dashboard` },
  });
  if (error) return { error: error.message.includes('registered') ? 'An account with this email already exists.' : 'The account could not be created. Please try again.' };
  if (!data.session) return { ok: 'We have sent you an email. Please open it and follow the link to activate your account.' };
  redirect('/dashboard');
}

export async function signIn(_prev, fd) {
  const id = String(fd.get('id') || '').trim();
  const password = String(fd.get('password') || '');
  let email = id.toLowerCase();
  if (!id.includes('@')) {
    const { data } = await supabaseAdmin().from('profiles').select('email').eq('phone', await normPhone(id)).maybeSingle();
    if (!data?.email) return { error: 'The mobile number or password is incorrect.' };
    email = data.email;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: error.message.toLowerCase().includes('confirm') ? 'Please activate your account from the email we sent you.' : 'The login details are incorrect.' };
  const { data: prof } = await sb.from('profiles').select('role, blocked').eq('id', data.user.id).single();
  if (!prof || prof.blocked) {
    await sb.auth.signOut();
    return { error: 'This account has been suspended. Please contact the academy.' };
  }
  redirect(prof.role !== 'student' ? '/staff' : '/dashboard');
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect('/');
}

export async function forgotPassword(_prev, fd) {
  const email = String(fd.get('email') || '').trim().toLowerCase();
  if (!email.includes('@')) return { error: 'Please enter the email address you registered with.' };
  const sb = await supabaseServer();
  await sb.auth.resetPasswordForEmail(email, { redirectTo: `${site()}/auth/callback?next=/account/password` });
  return { ok: 'If an account exists for this email, a reset link has been sent.' };
}

export async function setNewPassword(_prev, fd) {
  const password = String(fd.get('password') || '');
  if (password.length < 8) return { error: 'The password must be at least 8 characters.' };
  const sb = await supabaseServer();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: 'This link has expired. Please request a new one.' };
  return { ok: 'Your password has been updated.' };
}
