'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { submitExam } from '@/app/actions/exams';
import QuestionText from '@/components/QuestionText';
import EssayFiles from './EssayFiles';

const fmt = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0');
};

// The exam itself: answers are kept on this device while answering, and handed in automatically at the end
// With the anti-cheating option on, the question text and choices can't be selected, copied, cut, dragged or
// opened in the right-click / long-press menu. Typing, pasting and selecting inside the answer boxes still work.
const typing = (el) => !!el?.closest?.('input, textarea, select, [contenteditable="true"]');
const stop = (ev) => { if (!typing(ev.target)) ev.preventDefault(); };
const NOCOPY = { onCopy: stop, onCut: stop, onContextMenu: stop, onDragStart: stop };

export default function TakeExam({ examId, attemptId, studentId, deadline, questions, guard, ended, lang = 'en' }) {
  const ar = lang === 'ar';
  const t = (en, a) => (ar ? a : en);
  const [st, act, pending] = useActionState(submitExam, null);
  const form = useRef(null);
  const sent = useRef(false);
  const store = `ba-exam-${attemptId}`;
  const [left, setLeft] = useState(() => (deadline ? new Date(deadline).getTime() - Date.now() : null));
  const [saved, setSaved] = useState({});
  const [loaded, setLoaded] = useState(false);
  const files = useRef({});

  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(store) || '{}');
      files.current = d.__files && typeof d.__files === 'object' ? d.__files : {};
      setSaved(d);
    } catch { /* ignore */ }
    setLoaded(true);
  }, [store]);
  const keep = () => {
    if (!form.current) return;
    const d = {};
    for (const [k, v] of new FormData(form.current).entries()) if (/^(c|t)_/.test(k)) d[k] = String(v);
    d.__files = files.current;
    try { localStorage.setItem(store, JSON.stringify(d)); } catch { /* ignore */ }
  };
  const handIn = () => { if (sent.current || !form.current) return; sent.current = true; keep(); form.current.requestSubmit(); };

  useEffect(() => {
    if (!deadline) return;
    const end = new Date(deadline).getTime();
    const t = setInterval(() => {
      const l = end - Date.now();
      setLeft(l);
      if (l <= 0) { clearInterval(t); handIn(); }
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  useEffect(() => { if (ended) handIn(); /* time ran out while away */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);
  useEffect(() => { if (st?.error) sent.current = false; }, [st]);

  return (
    <form ref={form} action={act} onChange={keep} style={{ display: 'grid', gap: 14 }}
      onSubmit={(ev) => { if (!sent.current && !window.confirm(t('Hand in your answers now? You cannot change them afterwards.', 'هل تريد تسليم إجاباتك الآن؟ لن تستطيع تعديلها بعد التسليم.'))) { ev.preventDefault(); return; } sent.current = true; try { localStorage.removeItem(store); } catch { /* ignore */ } }}>
      <input type="hidden" name="exam_id" value={examId} />
      <input type="hidden" name="attempt_id" value={attemptId} />
      {left !== null && <span className={`timer ${left < 5 * 60e3 ? 'low' : ''}`} role="timer" aria-live="off">{t('Time left', 'الوقت المتبقي')} <span dir="ltr">{fmt(left)}</span></span>}
      {questions.map((q, i) => (
        <div className={`qcard${guard ? ' nocopy' : ''}`} key={q.id} {...(guard ? NOCOPY : {})}>
          <span className="qnum">{t('Question', 'سؤال')} {i + 1} · {q.points} {ar ? 'درجة' : q.points === 1 ? 'mark' : 'marks'}</span>
          <QuestionText text={q.body} guard={guard} />
          {q.img && <img className="qimg" src={q.img} alt={t('Question picture', 'صورة السؤال')} />}
          {q.kind === 'mcq' ? (
            <div className="choices" role="radiogroup">
              {(Array.isArray(q.choices) ? q.choices : []).map((c, n) => (
                <label className="choice" key={n}>
                  <input type="radio" name={`c_${q.id}`} value={n} defaultChecked={saved[`c_${q.id}`] === String(n)} key={`${n}-${saved[`c_${q.id}`] || ''}`} />
                  <span>{String.fromCharCode(65 + n)}. {c}</span>
                </label>
              ))}
            </div>
          ) : (
            <>
              <textarea name={`t_${q.id}`} rows={6} maxLength={10000} placeholder={t('Write your answer, or add photos or a PDF below', 'اكتب إجابتك، أو أضف صورًا أو PDF بالأسفل')} dir="auto" defaultValue={saved[`t_${q.id}`] || ''} key={saved[`t_${q.id}`] ? 'r' : 'e'} />
              {loaded && studentId && (
                <EssayFiles qid={q.id} studentId={studentId} attemptId={attemptId} ar={ar}
                  initial={(files.current[q.id] || []).map((f) => ({ path: f.path, name: f.name, url: '' }))}
                  onChange={(list) => { files.current = { ...files.current, [q.id]: list.map((f) => ({ path: f.path, name: f.name })) }; keep(); }} />
              )}
            </>
          )}
        </div>
      ))}
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Handing in…', 'جارٍ التسليم…') : t('Hand in', 'تسليم')}</button>
    </form>
  );
}
