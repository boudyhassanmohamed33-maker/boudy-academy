import { fmtEGP } from '@/lib/util';

// The course price as students see it. With a discount on, the old price is crossed out next to the new one.
// Prices always show in English digits, in both languages.
export const hasDiscount = (s) => !!s?.discount_on && s.discount_price !== null && s.discount_price !== undefined && Number(s.discount_price) < Number(s.month_price);
export const priceNow = (s) => (hasDiscount(s) ? Number(s.discount_price) : Number(s.month_price));
// The price after a promo code: the code works on the price after the course's own discount (whole pounds).
export const afterPromo = (s, p) => {
  const base = priceNow(s);
  if (!(Number(s?.month_price) > 0) || !p) return null;
  const v = p.discount_kind === 'percent' ? base * (1 - Number(p.discount) / 100) : base - Number(p.discount);
  return Math.max(0, Math.round(v));
};
// a promo code the student activated that applies to this course (one for this course first, then "any course")
export const promoFor = (promos, subjectId) => {
  const ok = (Array.isArray(promos) ? promos : []).filter((p) => p?.usable && p.redeemed_at && (!p.subject_id || p.subject_id === subjectId));
  return ok.find((p) => p.subject_id === subjectId) || ok[0] || null;
};

export default function PriceTag({ s, suffix = '', className = 'tag', style, lang = 'en' }) {
  if (!(Number(s?.month_price) > 0)) return null;
  if (!hasDiscount(s)) return <span className={className} style={style}>{fmtEGP(s.month_price, lang)}{suffix}</span>;
  return (
    <span className={`${className} price-d`} style={style}>
      <s aria-label={lang === 'ar' ? 'السعر القديم' : 'Old price'}>{fmtEGP(s.month_price, lang)}</s> <b>{Number(s.discount_price) === 0 ? (lang === 'ar' ? 'مجانًا' : 'Free') : fmtEGP(s.discount_price, lang)}{suffix}</b>
    </span>
  );
}

// The course price with the student's promo code, in steps: the normal price crossed out (only when the course
// has its own discount), the price after that discount crossed out in the code's colour, then the price after
// the code in its own badge.
export function PromoPrice({ s, p, lang = 'en', className = 'tag', style }) {
  const v = afterPromo(s, p);
  if (v === null) return null;
  const ar = lang === 'ar';
  return (
    <span className={`${className} price-d price-p`} style={style}>
      {hasDiscount(s) && <><s aria-label={ar ? 'السعر الأصلي' : 'Normal price'}>{fmtEGP(s.month_price, lang)}</s> </>}
      <s className="sp" aria-label={ar ? 'السعر قبل الكود' : 'Price before the code'}>{fmtEGP(priceNow(s), lang)}</s>{' '}
      <b className="pp">{v === 0 ? (ar ? 'مجانًا' : 'Free') : fmtEGP(v, lang)}</b>
    </span>
  );
}

// fees recorded by the admin for one student in one course
export function FeeStatus({ row, lang = 'en' }) {
  if (!row || !(Number(row.total) > 0 || Number(row.paid) > 0)) return null;
  const left = Math.max(0, Number(row.total) - Number(row.paid));
  const ar = lang === 'ar';
  return left <= 0
    ? <span className="tag ok">{ar ? 'تم السداد بالكامل' : 'Paid in full'}</span>
    : <span className="tag or">{ar ? 'المتبقي: ' : 'Remaining: '}{fmtEGP(left, lang)}{Number(row.paid) > 0 ? (ar ? ` (المدفوع ${fmtEGP(row.paid, lang)})` : ` (paid ${fmtEGP(row.paid)})`) : ''}</span>;
}
