import { cairo } from '@/lib/util';

// where an exam stands right now, for a label
export function examState(e, now = Date.now(), lang = 'en') {
  const ar = lang === 'ar';
  if (!e.published) return { t: ar ? 'مسودة' : 'Draft', c: '', open: false };
  if (e.opens_at && new Date(e.opens_at).getTime() > now) return { t: (ar ? 'يبدأ ' : 'Opens ') + cairo(e.opens_at, lang), c: 'or', open: false, soon: true };
  if (e.closes_at && new Date(e.closes_at).getTime() <= now) return { t: ar ? 'مغلق' : 'Closed', c: '', open: false, closed: true };
  return { t: e.closes_at ? (ar ? 'متاح حتى ' : 'Open until ') + cairo(e.closes_at, lang) : (ar ? 'متاح' : 'Open'), c: 'ok', open: true };
}
export const fmtScore = (n) => (n === null || n === undefined ? '–' : String(Math.round(Number(n) * 100) / 100));
