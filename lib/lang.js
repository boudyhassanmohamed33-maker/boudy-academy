import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { LANG_COOKIE, normLang, pick } from './i18n';
import { supabaseServer } from './supabase/server';

// the signed-in account's role, looked up once per page
const myRole = cache(async () => {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return data?.role || null;
});

// The language chosen on this device (cookie). Signing in copies the choice saved on the profile.
// Arabic is for visitors and students; staff and sales screens always stay in English.
export async function getLang() {
  const c = await cookies();
  const v = normLang(c.get(LANG_COOKIE)?.value);
  if (v === 'en') return 'en';
  const role = await myRole();
  if (role && role !== 'student') return 'en';
  return v;
}
export async function getT() {
  const lang = await getLang();
  return { lang, t: pick(lang) };
}
