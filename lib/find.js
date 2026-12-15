import { normPhone, toEnDigits } from '@/lib/phone';

// Text a row is searched by: name, email, code, mobile (lowercase).
export function findText(...parts) {
  return parts.filter(Boolean).map((x) => String(x)).join(' ').toLowerCase();
}
// Does the typed search match? A mobile typed as +20 / 0020 / without its 0 still matches.
export function matchFind(text, q) {
  const s = toEnDigits(q).trim().toLowerCase();
  if (!s) return true;
  if (String(text || '').includes(s)) return true;
  const ph = /^[+\d\s-]{4,}$/.test(s) ? normPhone(s) : '';
  return !!ph && String(text || '').includes(ph);
}
