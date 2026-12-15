'use client';
import Link from 'next/link';
import { useActionState, useCallback, useEffect, useState } from 'react';
import { redeemPromo } from '@/app/actions/promos';
import { Confetti } from '@/components/RequestButton';
import { useT } from '@/components/LangCtx';
import { waLink } from '@/lib/support';
import { afterPromo, priceNow, PriceReceipt, CouponIcon } from '@/components/PriceTag';
import { fmtEGP } from '@/lib/util';

// Flames on both sides of the card (pure CSS, stopped when the phone asks for less motion).
function Flames({ big }) {
  const side = (s) => (
    <span className={`flames ${s} ${big ? 'big' : ''}`} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ '--d': `${i * 0.23}s`, '--h': `${38 + ((i * 17) % 34)}%`, '--p': `${i * 19}%` }} />)}
    </span>
  );
  return <>{side('l')}{side('r')}</>;
}

// the admin's link for where to send the screenshot: kept only if it is an https link
function safeLink(raw) {
  try { const u = new URL(String(raw || '')); return u.protocol === 'https:' ? u : null; } catch { return null; }
}

// Arabic counts: 1 يوم، 2 يومان، 3-10 أيام، 11+ يومًا
const arCount = (n, [one, two, few, many]) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
function leftText(ms, t) {
  const min = Math.max(1, Math.ceil(ms / 60000));
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  const ar = [];
  const en = [];
  if (d) { ar.push(arCount(d, ['يوم واحد', 'يومان', 'أيام', 'يومًا'])); en.push(`${d} day${d > 1 ? 's' : ''}`); }
  if (h) { ar.push(arCount(h, ['ساعة واحدة', 'ساعتان', 'ساعات', 'ساعة'])); en.push(`${h} hour${h > 1 ? 's' : ''}`); }
  if (!d && m) { ar.push(arCount(m, ['دقيقة واحدة', 'دقيقتان', 'دقائق', 'دقيقة'])); en.push(`${m} minute${m > 1 ? 's' : ''}`); }
  return t(`${en.join(' and ')} left`, `متبقٍ ${ar.join(' و')}`);
}

// The offer's end, in Cairo time, plus a countdown that moves every 30 seconds (on the phone only, no server calls).
// When the time is up the card goes away by itself.
function EndsAt({ at, onEnd }) {
  const t = useT();
  const end = new Date(at).getTime();
  const [now, setNow] = useState(null);
  useEffect(() => {
    const tick = () => { const n = Date.now(); setNow(n); if (n >= end) onEnd(); };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [end, onEnd]);
  const loc = t('en-GB', 'ar-EG-u-nu-latn');
  const day = new Date(at).toLocaleDateString(loc, { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' });
  const time = new Date(at).toLocaleTimeString(loc, { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit', hour12: true });
  const soon = now !== null && end - now < 86400000;
  return (
    <div className={`promoends ${soon ? 'soon' : ''}`} role="note">
      <div className="pe1" suppressHydrationWarning>⏳ {t('The offer ends on', 'العرض ينتهي يوم')} <b>{day}</b> {t('at', 'الساعة')} <b dir="ltr">{time}</b></div>
      {now !== null && now < end && <div className="pe2">{leftText(end - now, t)}</div>}
    </div>
  );
}

// A promo code given to this student: type it in, then send a screenshot to the academy's WhatsApp.
export default function PromoCard({ p, wa, code }) {
  const t = useT();
  const lang = t('en', 'ar');
  const [st, act, pending] = useActionState(redeemPromo, null);
  const [party, setParty] = useState(false);
  const [over, setOver] = useState(false);
  const end = useCallback(() => setOver(true), []);
  const done = !!p.redeemed_at || !!st?.ok;
  useEffect(() => {
    if (!st?.ok) return undefined;
    setParty(true);
    const id = setTimeout(() => setParty(false), 2400);
    return () => clearTimeout(id);
  }, [st]);
  const off = p.discount_kind === 'percent' ? `${Number(p.discount)}%` : t(`EGP ${Number(p.discount)}`, `${Number(p.discount)} ج.م`);
  const course = p.subject_name || t('any course', 'أي كورس');
  // the course price before and after the code (the code works on the price after the course's own discount)
  const now = p.subject_id ? afterPromo(p, p) : null;
  const was = now !== null ? priceNow(p) : null;
  const price = (v) => (v === 0 ? t('Free', 'مجانًا') : fmtEGP(v, lang));
  const msg = t(
    `Hello, I activated the promo code ${p.code} (${off} off ${course}${now !== null ? `, new price ${price(now)}` : ''}).${code ? `\nMy student code: ${code}` : ''}\nScreenshot attached.`,
    `مرحبًا، فعّلت كود الخصم ${p.code} (خصم ${off} على ${course}${now !== null ? `، السعر الجديد ${price(now)}` : ''}).${code ? `\nكود الطالب: ${code}` : ''}\nمرفق صورة الشاشة.`,
  );
  if (over) return null;
  const link = p.share_kind && p.share_kind !== 'whatsapp' ? safeLink(p.share_link) : null;
  const waGroup = link && /(^|\.)(whatsapp\.com|wa\.me)$/i.test(link.hostname);
  const tgGroup = link && /(^|\.)(t\.me|telegram\.me)$/i.test(link.hostname);
  return (
    <div className={`promocard ${done ? 'on' : ''}`}>
      <Flames big={party} />
      {party && <Confetti />}
      <div className="promobody">
        <div className="promotop"><CouponIcon size={30} /> {t('A discount just for you', 'خصم مخصص لك')} <CouponIcon size={30} /></div>
        <div className="promooff">{t(`${off} off`, `خصم ${off}`)}</div>
        {now !== null && (
          <div className="promoprice" role="note" aria-label={t(`Price ${price(was)}, with the code ${price(now)}`, `السعر ${price(was)}، وبالكود ${price(now)}`)}>
            <PriceReceipt s={p} p={p} lang={lang} />
          </div>
        )}
        <div className="small">{t('On', 'على')} <b>{course}</b></div>
        {p.expires_at && <EndsAt at={p.expires_at} onEnd={end} />}
        {!done ? (
          <form action={act} className="promoform">
            <div className="small">{t('Your code', 'كودك')}: <b dir="ltr" className="promocode"><CouponIcon size={18} /> {p.code}</b></div>
            <input name="code" dir="ltr" maxLength={16} autoComplete="off" placeholder={t('Type the code here', 'اكتب الكود هنا')} aria-label={t('Promo code', 'كود الخصم')} required />
            <button className="btn" disabled={pending}>{pending ? t('Checking…', 'جارٍ التحقق…') : t('Activate the discount', 'تفعيل الخصم')}</button>
            {st?.error && <p className="err small" role="alert" style={{ margin: 0 }}>{st.error}</p>}
          </form>
        ) : (
          <div className="promoform">
            <p style={{ margin: 0 }}><b>✓ {t('Discount activated', 'تم تفعيل الخصم')}</b> <span dir="ltr" className="promocode">{p.code}</span></p>
            {link ? (
              <>
                <p className="small" style={{ margin: 0 }}>{p.share_kind === 'group'
                  ? t('Take a screenshot of this card and send it in the group to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وأرسلها في الجروب لتحصل على الكورس بالسعر الجديد.')
                  : p.share_kind === 'post'
                    ? t('Take a screenshot of this card, post it on your account and mention the academy\'s page in the post to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وانشرها في منشور على حسابك مع منشن لصفحة الأكاديمية لتحصل على الكورس بالسعر الجديد.')
                    : t('Take a screenshot of this card and put it in a comment on this post to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وضعها في كومنت على هذا المنشور لتحصل على الكورس بالسعر الجديد.')}</p>
                <a className={`btn ${waGroup ? 'wa' : ''}`} href={link.href} target="_blank" rel="noopener noreferrer">
                  {p.share_kind === 'group'
                    ? (waGroup ? t('Open the WhatsApp group', 'فتح جروب الواتساب') : tgGroup ? t('Open the Telegram group', 'فتح جروب التليجرام') : t('Open the group', 'فتح الجروب'))
                    : p.share_kind === 'post' ? t('Open the academy\'s page', 'فتح صفحة الأكاديمية') : t('Open the post', 'فتح المنشور')}
                </a>
              </>
            ) : wa ? (
              <>
                <p className="small" style={{ margin: 0 }}>{t('Take a screenshot of this card and send it to the academy on WhatsApp to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وأرسلها إلى الأكاديمية على واتساب لتحصل على الكورس بالسعر الجديد.')}</p>
                <a className="btn wa" href={waLink(wa, msg)} target="_blank" rel="noopener noreferrer">{t('Open WhatsApp', 'فتح واتساب')} <span dir="ltr">{wa}</span></a>
              </>
            ) : (
              <>
                <p className="small" style={{ margin: 0 }}>{t('Take a screenshot of this card and send it to the academy to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وأرسلها إلى الأكاديمية لتحصل على الكورس بالسعر الجديد.')}</p>
                <Link className="btn sm ghost" href="/ask" style={{ color: 'inherit' }}>{t('Send it through Messages', 'أرسلها من خلال الرسائل')}</Link>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
