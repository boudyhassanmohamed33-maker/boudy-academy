'use client';
import { useActionState } from 'react';
import { useT } from '@/components/LangCtx';
import { requestQuestPass } from '@/app/actions/quest';
import InstaPayBox from '@/components/InstaPayBox';

// Paid game entry for a student with no course: how much, where to transfer, "I sent it", and where to send the screenshot.
// proof: { href, text } set by the admin (a link or a number), or null.
// cash: the cash wallet numbers; insta: { target } the admin's InstaPay link or address (both from «أرقام الدعم»).
export default function QuestPassCard({ price, wallet, cash = '', insta = null, proof, pending }) {
  const t = useT();
  const [st, act, busy] = useActionState(requestQuestPass, null);
  const waiting = pending || !!st?.ok;
  const proofEl = proof ? (
    <p className="small" style={{ margin: '6px 0 0' }}>
      {t('Send the transfer screenshot here:', 'أرسل صورة التحويل هنا:')}{' '}
      {proof.href ? <a href={proof.href} target="_blank" rel="noopener noreferrer" dir="ltr">{proof.text}</a> : <b dir="auto">{proof.text}</b>}
    </p>
  ) : (
    <p className="small" style={{ margin: '6px 0 0' }}>{t('Send the transfer screenshot to the academy in the messages.', 'أرسل صورة التحويل للأكاديمية في الرسائل.')}</p>
  );
  return (
    <div className="panel qpass">
      <div className="qpass-top">
        <span className="qpass-ic" aria-hidden="true">🎟️</span>
        <div>
          <b>{t('Game entry with questions + the prize draw', 'دخول اللعبة بالأسئلة + السحب على الجائزة')}</b>
          <p className="small" style={{ margin: '2px 0 0' }}>{t('Play with questions from the courses, collect points, climb the ranking and enter the draw, without joining a course.', 'العب بأسئلة من الكورسات، واجمع النقاط، واصعد في الترتيب، وادخل السحب، بدون الاشتراك في كورس.')}</p>
        </div>
        <span className="qpass-price" dir="ltr">{price} {t('EGP', 'ج')}</span>
      </div>
      {waiting ? (
        <div className="qpass-wait" role="status">
          <b>⏳ {t('Waiting for the team to check your transfer', 'في انتظار مراجعة الفريق للتحويل')}</b>
          {proofEl}
        </div>
      ) : (
        <form action={act} className="cform">
          <ol className="small qpass-steps">
            <li>{t(`Transfer ${price} EGP by InstaPay or a mobile wallet`, `حوّل ${price} جنيه عن طريق إنستاباي أو المحفظة`)}{!cash && !insta && wallet ? <>: <b dir="auto">{wallet}</b></> : (cash || insta) ? ':' : '.'}
              {cash && (
                <span className="qpaynums">
                  <span>{t('Cash wallets', 'محافظ الكاش')}: <b dir="ltr">{cash}</b></span>
                </span>
              )}
              {insta && <InstaPayBox target={insta.target} amount={price > 0 ? price : null} compact />}
              {(cash || insta) && wallet ? <span className="small" style={{ display: 'block' }} dir="auto">{wallet}</span> : null}</li>
            <li>{t('Press "I sent the transfer".', 'اضغط «أرسلت التحويل».')}</li>
            <li>{t('Send the transfer screenshot; the team opens the game for you after checking it.', 'أرسل صورة التحويل، وسيفتح لك الفريق اللعبة بعد المراجعة.')}</li>
          </ol>
          <label className="f">{t('Transfer number or the name you sent from (optional)', 'رقم التحويل أو الاسم الذي حوّلت منه (اختياري)')}<input name="ref" maxLength={120} dir="auto" /></label>
          {st?.error && <p className="err" style={{ margin: '6px 0' }}>{st.error}</p>}
          <button className="btn" disabled={busy}>{busy ? t('Sending…', 'جارٍ الإرسال…') : t('I sent the transfer', 'أرسلت التحويل')}</button>
          {proofEl}
        </form>
      )}
      {st?.ok && <p className="okmsg" style={{ margin: '6px 0 0' }}>{st.ok}</p>}
    </div>
  );
}
