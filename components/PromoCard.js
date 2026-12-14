'use client';
import { useActionState, useEffect, useState } from 'react';
import { redeemPromo } from '@/app/actions/promos';
import { Confetti } from '@/components/RequestButton';
import { useT } from '@/components/LangCtx';
import { waLink } from '@/lib/support';

// Flames on both sides of the card (pure CSS, stopped when the phone asks for less motion).
function Flames({ big }) {
  const side = (s) => (
    <span className={`flames ${s} ${big ? 'big' : ''}`} aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <i key={i} style={{ '--d': `${i * 0.23}s`, '--h': `${38 + ((i * 17) % 34)}%`, '--p': `${i * 19}%` }} />)}
    </span>
  );
  return <>{side('l')}{side('r')}</>;
}

// A promo code given to this student: type it in, then send a screenshot to the academy's WhatsApp.
export default function PromoCard({ p, wa, code }) {
  const t = useT();
  const [st, act, pending] = useActionState(redeemPromo, null);
  const [party, setParty] = useState(false);
  const done = !!p.redeemed_at || !!st?.ok;
  useEffect(() => {
    if (!st?.ok) return undefined;
    setParty(true);
    const id = setTimeout(() => setParty(false), 2400);
    return () => clearTimeout(id);
  }, [st]);
  const off = p.discount_kind === 'percent' ? `${Number(p.discount)}%` : t(`EGP ${Number(p.discount)}`, `${Number(p.discount)} ج.م`);
  const course = p.subject_name || t('any course', 'أي كورس');
  const msg = t(
    `Hello, I activated the promo code ${p.code} (${off} off ${course}).${code ? `\nMy student code: ${code}` : ''}\nScreenshot attached.`,
    `مرحبًا، فعّلت كود الخصم ${p.code} (خصم ${off} على ${course}).${code ? `\nكود الطالب: ${code}` : ''}\nمرفق صورة الشاشة.`,
  );
  return (
    <div className={`promocard ${done ? 'on' : ''}`}>
      <Flames big={party} />
      {party && <Confetti />}
      <div className="promobody">
        <div className="promotop">🔥 {t('A discount just for you', 'خصم مخصص لك')} 🔥</div>
        <div className="promooff">{t(`${off} off`, `خصم ${off}`)}</div>
        <div className="small">{t('On', 'على')} <b>{course}</b>{p.expires_at ? <> · {t('until', 'حتى')} {new Date(p.expires_at).toLocaleDateString(t('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' })}</> : null}</div>
        {!done ? (
          <form action={act} className="promoform">
            <div className="small">{t('Your code', 'كودك')}: <b dir="ltr" className="promocode">{p.code}</b></div>
            <input name="code" dir="ltr" maxLength={16} autoComplete="off" placeholder={t('Type the code here', 'اكتب الكود هنا')} aria-label={t('Promo code', 'كود الخصم')} required />
            <button className="btn" disabled={pending}>{pending ? t('Checking…', 'جارٍ التحقق…') : t('Activate the discount', 'تفعيل الخصم')}</button>
            {st?.error && <p className="err small" role="alert" style={{ margin: 0 }}>{st.error}</p>}
          </form>
        ) : (
          <div className="promoform">
            <p style={{ margin: 0 }}><b>✓ {t('Discount activated', 'تم تفعيل الخصم')}</b> <span dir="ltr" className="promocode">{p.code}</span></p>
            <p className="small" style={{ margin: 0 }}>{t('Take a screenshot of this card and send it to the academy on WhatsApp to get the course at the new price.', 'خذ صورة شاشة لهذا الكارت وأرسلها إلى الأكاديمية على واتساب لتحصل على الكورس بالسعر الجديد.')}</p>
            {wa ? (
              <a className="btn wa" href={waLink(wa, msg)} target="_blank" rel="noopener noreferrer">{t('Send on WhatsApp', 'إرسال على واتساب')}</a>
            ) : (
              <p className="small mut" style={{ margin: 0 }}>{t('Send it to the academy through Messages.', 'أرسلها إلى الأكاديمية من خلال الرسائل.')}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
