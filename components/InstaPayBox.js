'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';

// round 31: pay by InstaPay. The button opens the academy's InstaPay link (or copies its InstaPay address);
// when the price is known, the exact amount shows with a one-tap copy. InstaPay links carry no amount,
// so the student pastes the copied amount inside InstaPay.
export default function InstaPayBox({ target, amount = null, label = '', compact = false }) {
  const t = useT();
  const [done, setDone] = useState('');
  const isLink = /^https:\/\/[^\s]+$/i.test(String(target || ''));
  const amt = Number(amount) > 0 ? Math.round(Number(amount) * 100) / 100 : null;
  const copy = async (text, what) => {
    try { await navigator.clipboard.writeText(String(text)); setDone(what); setTimeout(() => setDone(''), 2000); } catch {}
  };
  if (!target) return null;
  return (
    <div className={`instabox${compact ? ' compact' : ''}`}>
      <div className="instatop">
        <span className="instaic" aria-hidden="true">⚡</span>
        <span><b>{label || t('Pay by InstaPay', 'الدفع بإنستاباي')}</b>
          {!isLink && <span className="small" style={{ display: 'block' }} dir="ltr">{target}</span>}</span>
      </div>
      {amt !== null && (
        <div className="instaamt">
          <span className="small">{t('Amount to pay', 'المبلغ المطلوب')}</span>
          <b dir="ltr">{amt} {t('EGP', 'جنيه')}</b>
          <button type="button" className="btn sm ghost" onClick={() => copy(amt, 'amt')}>{done === 'amt' ? t('Copied', 'تم النسخ') : t('Copy the amount', 'نسخ المبلغ')}</button>
        </div>
      )}
      <div className="instabtns">
        {isLink
          ? <a className="btn sm" href={target} target="_blank" rel="noopener noreferrer">{t('Open InstaPay', 'افتح إنستاباي')}</a>
          : <button type="button" className="btn sm" onClick={() => copy(target, 'to')}>{done === 'to' ? t('Copied', 'تم النسخ') : t('Copy the InstaPay address', 'نسخ عنوان إنستاباي')}</button>}
      </div>
      {amt !== null && <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Copy the amount first, then paste it in InstaPay.', 'انسخ المبلغ الأول، وبعدين الصقه في إنستاباي.')}</p>}
    </div>
  );
}
