'use server';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { LANG_COOKIE, normLang } from '@/lib/i18n';
import { supabaseServer } from '@/lib/supabase/server';

// English / العربية: saved on this device, and on the profile when signed in
export async function setLang(lang) {
  const v = normLang(lang);
  (await cookies()).set(LANG_COOKIE, v, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (user) await sb.from('profiles').update({ lang: v }).eq('id', user.id);
  revalidatePath('/', 'layout');
  return v;
}
