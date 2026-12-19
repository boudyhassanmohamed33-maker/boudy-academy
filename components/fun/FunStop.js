'use client';
import { useState, useTransition } from 'react';
import { answerFun } from '@/app/actions/fun';
import { Confetti } from '@/components/RequestButton';
import { useT } from '@/components/LangCtx';

// Round 32: a question that stops the lesson video. The student gets 3 tries, each with a different question
// when the teacher wrote more than one. A right answer carries on the video; 3 wrong answers send the video
// back to the start of this part to watch it again, then the question comes back.
export default function FunStop({ a, done, rewind }) {
  const t = useT();
  const d = a.data || {};
  const items = [{ q: d.q, options: d.options }, ...(Array.isArray(d.more) ? d.more : [])]
    .map((x, i) => ({ ...x, i })).filter((x) => x && Array.isArray(x.options) && x.options.length >= 2);
  const [k, setK] = useState(0);
  const [res, setRes] = useState(null);
  const [pick, setPick] = useState(null);
  const [err, setErr] = useState('');
  const [party, setParty] = useState(false);
  const [pending, start] = useTransition();
  if (!items.length) return <button type="button" className="btn" onClick={done}>{t('Continue the video ▶', 'تابع الفيديو ▶')}</button>;
  const cur = items[k % items.length];
  const send = (i) => start(async () => {
    setErr(''); setPick(i);
    const r = await answerFun(a.id, { pick: String(i), item: cur.i }).catch(() => null);
    if (!r?.ok) { setErr(t('Could not check the answer. Please try again.', 'تعذر التحقق من الإجابة، حاول مرة أخرى.')); setPick(null); return; }
    setRes(r);
    if (r.correct) { setParty(true); setTimeout(() => setParty(false), 1500); }
  });
  const next = () => { setK(k + 1); setRes(null); setPick(null); };
  const last = k >= 2;
  return (
    <div className="funcard k-quiz funstopq">
      {party && <Confetti />}
      <div className="funhead">
        <span className="tag">{t(`Try ${k + 1} of 3`, `المحاولة ${k + 1} من 3`)}</span>
        {a.title ? <b>{a.title}</b> : null}
      </div>
      <p className="funq" dir="auto">{cur.q}</p>
      <div className="funopts">
        {cur.options.map((o, i) => {
          const cls = res ? (res.correct && i === pick ? 'right' : i === pick ? 'wrong' : '') : '';
          return <button key={`${k}-${i}`} type="button" className={`funopt ${cls}`} disabled={pending || !!res} onClick={() => send(i)} dir="auto">{o}</button>;
        })}
      </div>
      {err && <p className="err small">{err}</p>}
      {res && res.correct && (
        <div className="funres ok" role="status">✓ {t('Correct!', 'إجابة صحيحة!')}{res.points > 0 ? <b className="funpts"> +{res.points} 🔥</b> : null}
          <button type="button" className="btn" onClick={done}>{t('Continue the video ▶', 'تابع الفيديو ▶')}</button></div>
      )}
      {res && !res.correct && !last && (
        <div className="funres bad" role="status">✗ {t('Not quite. Try another question.', 'إجابة غير صحيحة. جرّب سؤالًا آخر.')}
          <button type="button" className="btn sm" onClick={next}>{t('Next question', 'السؤال التالي')}</button></div>
      )}
      {res && !res.correct && last && (
        <div className="funres bad" role="status">✗ {t('Three tries without the right answer. Watch this part again, then the question comes back.', 'ثلاث محاولات بدون الإجابة الصحيحة. شاهد هذا الجزء مرة أخرى، وبعدها يظهر السؤال من جديد.')}
          <button type="button" className="btn" onClick={rewind}>{t('Watch this part again ↺', 'إعادة مشاهدة الجزء ↺')}</button></div>
      )}
    </div>
  );
}
