import { fmtEGP } from '@/lib/util';

// The course price as students see it. With a discount on, the old price is crossed out next to the new one.
// Prices always show in English digits, in both languages.
export const hasDiscount = (s) => !!s?.discount_on && s.discount_price !== null && s.discount_price !== undefined && Number(s.discount_price) < Number(s.month_price);
export const priceNow = (s) => (hasDiscount(s) ? Number(s.discount_price) : Number(s.month_price));

export default function PriceTag({ s, suffix = '', className = 'tag', style, lang = 'en' }) {
  if (!(Number(s?.month_price) > 0)) return null;
  if (!hasDiscount(s)) return <span className={className} style={style}>{fmtEGP(s.month_price, lang)}{suffix}</span>;
  return (
    <span className={`${className} price-d`} style={style}>
      <s aria-label={lang === 'ar' ? 'السعر القديم' : 'Old price'}>{fmtEGP(s.month_price, lang)}</s> <b>{Number(s.discount_price) === 0 ? (lang === 'ar' ? 'مجانًا' : 'Free') : fmtEGP(s.discount_price, lang)}{suffix}</b>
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
