export const fmtEGP = (n) => `${Number(n).toLocaleString('ar-EG')} ج.م`;
export const termPrice = (s) => Math.round(Number(s.month_price) * s.term_months * (1 - s.term_discount / 100));
export const fmtDur = (min) => {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} ساعة${m ? ` و${m} دقيقة` : ''}` : `${m} دقيقة`;
};
export const initials = (s) => (s.code || s.name_en || s.name || '?').replace(/[^A-Za-z0-9؀-ۿ]/g, '').slice(0, 3).toUpperCase();
export const KIND = { quiz: 'مراجعة كويز', mid: 'مراجعة ميد ترم', final: 'مراجعة فاينل', book: 'كتاب', bank: 'بنك أسئلة' };
// chapters text, one per line: "1:35 title" = hour:minute, or "1:35:20 title" = hour:minute:second
export function parseChapters(text) {
  return String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const m = l.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.+)$/);
    if (!m) return null;
    const t = m[3] !== undefined ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 3600 + (+m[2]) * 60;
    return { t, title: m[4].slice(0, 120) };
  }).filter(Boolean);
}
export const fmtT = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h + ':' + String(m).padStart(2, '0') + (x ? ':' + String(x).padStart(2, '0') : ''); };
// "مستني من ٣ ساعات"
export const since = (d) => {
  if (!d) return '';
  const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
  if (m < 1) return 'دلوقتي';
  if (m < 60) return `${m} دقيقة`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} ساعة`;
  return `${Math.round(h / 24)} يوم`;
};
export const cairo = (d) => new Date(d).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
