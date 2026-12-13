// Two languages for students: English (default) and formal Arabic (right to left).
// Used in server and browser code alike. Usage: const t = pick(lang); t('Sign in', 'تسجيل الدخول')
export const LANG_COOKIE = 'ba-lang';
export const normLang = (v) => (v === 'ar' ? 'ar' : 'en');
export const pick = (lang) => (en, ar) => (lang === 'ar' ? ar : en);
export const dirOf = (lang) => (lang === 'ar' ? 'rtl' : 'ltr');
// Arabic text, but numbers and dates always in English digits (0-9)
export const locale = (lang) => (lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
