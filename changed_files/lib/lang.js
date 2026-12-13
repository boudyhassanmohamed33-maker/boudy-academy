import 'server-only';
import { cookies } from 'next/headers';
import { normLang, pick } from './i18n';
import { LANG_COOKIE } from './i18n';

// The language chosen on this device (cookie). Signing in copies the choice saved on the profile.
// Everyone can choose: visitors, students, the team, sales and the admin.
export async function getLang() {
  const c = await cookies();
  return normLang(c.get(LANG_COOKIE)?.value);
}
export async function getT() {
  const lang = await getLang();
  return { lang, t: pick(lang) };
}
