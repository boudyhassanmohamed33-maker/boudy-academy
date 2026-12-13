// Egyptian mobile numbers, the same on the phone and on the server.
// Arabic or Persian digits become English digits; spaces, dashes, brackets and + go;
// +20 / 0020 / 20 in front become 0; a number typed without its first 0 (10xxxxxxxx) gets it back.
const AR = '٠١٢٣٤٥٦٧٨٩', FA = '۰۱۲۳۴۵۶۷۸۹';
export function toEnDigits(s) {
  return String(s ?? '').replace(/[٠-٩۰-۹]/g, (c) => String(AR.includes(c) ? AR.indexOf(c) : FA.indexOf(c)));
}
export function normPhone(p) {
  let d = toEnDigits(p).replace(/[^\d]/g, '');
  if (d.startsWith('0020') && d.length === 14) d = '0' + d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  else if (d.startsWith('1') && d.length === 10) d = '0' + d;
  return d;
}
export const okPhone = (d) => /^01[0125]\d{8}$/.test(d);
export const okEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
