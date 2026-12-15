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
  const ok = (Array.isArray(promos) ? promos : []).filter((p) => p?.usable && !p.done && p.redeemed_at && (!p.subject_id || p.subject_id === subjectId));
  return ok.find((p) => p.subject_id === subjectId) || ok[0] || null;
};

// discount percentages, rounded: the academy's own course discount, and the code's (a fixed amount is shown as the
// share of the price it comes off)
export const academyPct = (s) => (hasDiscount(s) && Number(s.month_price) > 0 ? Math.round((1 - Number(s.discount_price) / Number(s.month_price)) * 100) : 0);
export const codePct = (s, p) => {
  const base = priceNow(s);
  if (!p || !(base > 0)) return 0;
  return p.discount_kind === 'percent' ? Math.round(Number(p.discount)) : Math.round((Math.min(Number(p.discount), base) / base) * 100);
};
const Pct = ({ n, kind }) => (n > 0 ? <em className={`pct ${kind}`} dir="ltr">-{n}%</em> : null);

export default function PriceTag({ s, suffix = '', className = 'tag', style, lang = 'en' }) {
  if (!(Number(s?.month_price) > 0)) return null;
  if (!hasDiscount(s)) return <span className={className} style={style}>{fmtEGP(s.month_price, lang)}{suffix}</span>;
  return (
    <span className={`${className} price-d`} style={style}>
      <s aria-label={lang === 'ar' ? 'السعر القديم' : 'Old price'}>{fmtEGP(s.month_price, lang)}</s> <b>{Number(s.discount_price) === 0 ? (lang === 'ar' ? 'مجانًا' : 'Free') : fmtEGP(s.discount_price, lang)}{suffix}</b>
    </span>
  );
}

// The academy's sign for "promo-code discount": a gold coupon ticket with a % on it. The same sign is on the
// promo card and on the price after the code, so the student links the two at a glance. A light shine passes over
// it every few seconds (CSS only; still when the phone asks for less motion).
export function CouponIcon({ size = 22, title, dark = false }) {
  const body = dark ? '#2b1a00' : '#ffc53d', line = dark ? '#ffc53d' : '#a86b00', mark = dark ? '#ffd166' : '#6b3f00';
  return (
    <span className="cpn" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : 'true'}>
      <svg viewBox="0 0 26 18" width={size} height={Math.round(size * 18 / 26)} focusable="false">
        <path d="M3 1.5h20a1.5 1.5 0 0 1 1.5 1.5v3.6a2.4 2.4 0 0 0 0 4.8V15a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 15v-3.6a2.4 2.4 0 0 0 0-4.8V3A1.5 1.5 0 0 1 3 1.5z" fill={body} stroke={line} strokeWidth="1" />
        <path d="M3 2.6h20v4H3z" fill={dark ? '#5a3a00' : '#ffe08a'} opacity=".55" />
        <path d="M8.3 3v12" stroke={line} strokeWidth="1" strokeDasharray="1.6 1.4" />
        <circle cx="13.6" cy="6.4" r="1.5" fill={mark} />
        <circle cx="19.4" cy="11.6" r="1.5" fill={mark} />
        <path d="M19.8 5.2l-6.6 7.6" stroke={mark} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

// The course price with the student's promo code, in two steps and no extra words:
//   1) the academy's own discount on the course (only when there is one): normal price crossed -> price after it
//   2) the code: price before the code crossed -> the final price in a green pill with the coupon sign
// noBase: leave step 1 out (the course page already shows it on the "Course fee" line).
export function PromoPrice({ s, p, lang = 'en', className = '', style, noBase = false }) {
  const v = afterPromo(s, p);
  if (v === null) return null;
  const ar = lang === 'ar';
  const arrow = <span className="pp-arr" aria-hidden="true">{ar ? '←' : '→'}</span>;
  const money = (x) => (x === 0 ? (ar ? 'مجانًا' : 'Free') : fmtEGP(x, lang));
  return (
    <span className={`pp-wrap ${className}`} style={style}>
      {hasDiscount(s) && !noBase && (
        <span className="pp-step pp-acad">
          <Pct n={academyPct(s)} kind="ac" /><s aria-label={ar ? 'السعر الأصلي' : 'Normal price'}>{fmtEGP(s.month_price, lang)}</s>{arrow}<b aria-label={ar ? `بعد خصم الأكاديمية ${money(priceNow(s))}` : `After the academy discount ${money(priceNow(s))}`}>{money(priceNow(s))}</b>
        </span>
      )}
      <span className="pp-step pp-code">
        <s aria-label={ar ? 'السعر قبل الكود' : 'Price before the code'}>{fmtEGP(priceNow(s), lang)}</s>{arrow}
        <b className="pp-final"><CouponIcon size={22} dark title={ar ? 'سعر كود الخصم' : 'Promo code price'} /><Pct n={codePct(s, p)} kind="cd" /><span>{money(v)}</span></b>
      </span>
    </span>
  );
}

// The price as a small receipt, for the promo card and the course page: the course price, the academy's discount
// (with its %), the code's discount (coupon sign + %), the final price as the big green figure, and what they save.
export function PriceReceipt({ s, p, lang = 'en' }) {
  const v = afterPromo(s, p);
  if (v === null) return null;
  const ar = lang === 'ar';
  const money = (x) => (x === 0 ? (ar ? 'مجانًا' : 'Free') : fmtEGP(x, lang));
  const full = Number(s.month_price);
  const acad = hasDiscount(s);
  const save = Math.max(0, full - v);
  return (
    <div className="rcpt" role="group" aria-label={ar ? 'تفاصيل السعر' : 'Price details'}>
      <div className="rc-row">
        <span className="rc-l">{ar ? 'سعر الكورس' : 'Course price'}</span>
        <s className="rc-v">{fmtEGP(full, lang)}</s>
      </div>
      {acad && (
        <div className="rc-row">
          <span className="rc-l"><Pct n={academyPct(s)} kind="ac" /> {ar ? 'خصم الأكاديمية' : 'Academy discount'}</span>
          <s className="rc-v">{fmtEGP(priceNow(s), lang)}</s>
        </div>
      )}
      <div className="rc-cut" aria-hidden="true" />
      <div className="rc-row rc-final">
        <span className="rc-l"><CouponIcon size={30} title={ar ? 'كود الخصم' : 'Promo code'} /> <Pct n={codePct(s, p)} kind="cd" /></span>
        <b className="rc-hero">{money(v)}</b>
      </div>
      {save > 0 && <div className="rc-save">{ar ? 'وفّرت' : 'You save'} <b>{fmtEGP(save, lang)}</b></div>}
    </div>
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
