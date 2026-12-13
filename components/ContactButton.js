'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { sendInquiry } from '@/app/actions/inquiry';
import Icon from './Icon';
import { pick } from '@/lib/i18n';

// Floating "Contact us" button for visitors with no account (a student or a parent).
// The question goes to the academy's Visitor questions page, separate from students' chats.
export default function ContactButton({ lang = 'en' }) {
  const t = pick(lang);
  const [open, setOpen] = useState(false);
  const [st, act, pending] = useActionState(sendInquiry, null);
  const [t0, setT0] = useState(0);
  const box = useRef(null);
  useEffect(() => { if (open) { setT0(Date.now()); box.current?.querySelector('input[name=name]')?.focus(); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  return (
    <>
      <button type="button" className="fab" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Icon n="chat" /><span>{t('Have a question?', 'لو عندك استفسار')}</span>
      </button>
      {open && (
        <div className="modalbg" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal panel" role="dialog" aria-modal="true" aria-labelledby="inqh" ref={box}>
            <button type="button" className="mclose" onClick={() => setOpen(false)} aria-label={t('Close', 'إغلاق')}><Icon n="x" /></button>
            <h3 id="inqh" style={{ marginTop: 0 }}>{t('Have a question?', 'عندك سؤال؟')}</h3>
            <p className="small mut">{t('Not registered yet? Ask the academy team about courses, prices or how to join. We will call or message you back.', 'لم تسجل بعد؟ اسأل فريق الأكاديمية عن الكورسات أو الأسعار أو طريقة الاشتراك، وسنتواصل معك.')}</p>
            {st?.ok ? (
              <p className="okmsg" role="status">{st.ok}</p>
            ) : (
              <form action={act}>
                <input type="hidden" name="t0" value={t0} />
                <div className="hp" aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                <div className="seg2 small2" role="radiogroup" aria-label={t('Who is asking?', 'من يسأل؟')}>
                  <label><input type="radio" name="asker" value="student" defaultChecked /> {t('Student', 'طالب')}</label>
                  <label><input type="radio" name="asker" value="parent" /> {t('Parent', 'ولي أمر')}</label>
                </div>
                <label className="f">{t('Name', 'الاسم')}<input name="name" maxLength={80} required autoComplete="name" /></label>
                <label className="f">{t('Mobile number', 'رقم الهاتف')}
                  <span className="ifield phone"><span className="pre" dir="ltr">🇪🇬 +20</span><input name="phone" type="tel" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" required autoComplete="tel" /></span>
                </label>
                <label className="f">{t('Email', 'البريد الإلكتروني')} <small>{t('Optional', 'اختياري')}</small><input name="email" type="email" dir="ltr" maxLength={120} autoComplete="email" /></label>
                <label className="f">{t('Your question', 'سؤالك')}<textarea name="question" rows={4} maxLength={1500} required /></label>
                {st?.error && <p className="err" role="status">{st.error}</p>}
                <button className="btn" type="submit" style={{ width: '100%' }} disabled={pending}><Icon n="send" />{pending ? t('Sending…', 'جارٍ الإرسال…') : t('Send question', 'إرسال السؤال')}</button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
