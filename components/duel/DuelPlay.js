'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/components/LangCtx';
import QuestionText from '@/components/QuestionText';
import * as snd from '@/lib/quest/sound';
import { duelNext, duelAnswer } from '@/app/actions/duels';

// one side of a duel: the same timed questions as the classmate, one at a time. The time is kept on the server.
// The score of the other side stays hidden until both have finished.
export default function DuelPlay({ id }) {
  const t = useT();
  const router = useRouter();
  const [st, setSt] = useState({ phase: 'ready' });
  const [left, setLeft] = useState(0);
  const timer = useRef(null);
  const busy = useRef(false);
  const pickRef = useRef(() => {});

  const load = async () => {
    const r = await duelNext(id);
    if (r?.error || r?.over) { setSt({ phase: 'over' }); return; }
    if (r?.done) { setSt({ phase: 'done', ...r }); router.refresh(); return; }
    setSt({ phase: 'q', ...r, picked: null, res: null });
    setLeft(r.seconds);
  };
  useEffect(() => {
    clearInterval(timer.current);
    if (st.phase !== 'q' || st.res) return undefined;
    let s = st.seconds || 0;
    timer.current = setInterval(() => {
      s -= 1; setLeft(Math.max(0, s));
      if (s <= 0) { clearInterval(timer.current); pickRef.current(null); return; }
      if (s <= 3) snd.sfx.tap();
    }, 1000);
    return () => clearInterval(timer.current);
  }, [st.phase, st.index, st.res, st.seconds]);

  async function pick(i) {
    if (busy.current || st.phase !== 'q' || st.res) return;
    busy.current = true;
    clearInterval(timer.current);
    const r = await duelAnswer(id, st.index, i);
    busy.current = false;
    if (r?.error) { await load(); return; }
    if (r.ok) snd.sfx.right(); else snd.sfx.wrong();
    setSt((p) => ({ ...p, picked: i, res: r }));
  }
  useEffect(() => { pickRef.current = pick; });
  const next = async () => {
    if (st.res?.done) { snd.sfx.win(); setSt({ phase: 'done', ...st.res }); router.refresh(); return; }
    await load();
  };

  if (st.phase === 'ready') {
    return (
      <div className="panel duelplay">
        <p>{t('Each question has its own timer. A right answer gives 100, and up to 50 more for answering fast. Leaving the page does not stop the clock.', 'لكل سؤال وقت. الإجابة الصحيحة = 100، وحتى 50 زيادة للإجابة السريعة. الخروج من الصفحة لا يوقف الوقت.')}</p>
        <button type="button" className="btn big" onClick={() => { snd.unlock(); snd.sfx.door(); load(); }}>{t('Start', 'ابدأ')} ⚔️</button>
      </div>
    );
  }
  if (st.phase === 'over') return <p className="panel mut">{t('This duel is over.', 'هذا التحدي انتهى.')}</p>;
  if (st.phase === 'done') {
    return (
      <div className="panel duelplay">
        <h3 style={{ marginTop: 0 }}>{t('You finished!', 'أنهيت دورك!')} 🎯</h3>
        <p>{t(`Your score: ${st.score} (${st.right} of ${st.total} right).`, `نتيجتك: ${st.score} (${st.right} من ${st.total} صحيحة).`)}</p>
        <p className="mut">{t('The winner shows once both of you finish. We will send you a notification.', 'الفائز يظهر بعد أن ينهي الاثنان، وسيصلك إشعار.')}</p>
      </div>
    );
  }
  const q = st.question || {};
  const pct = Math.max(0, Math.min(100, (left / (st.full || 1)) * 100));
  return (
    <div className="panel duelplay">
      <div className="duelhead"><span>{t(`Question ${st.index + 1} of ${st.total}`, `السؤال ${st.index + 1} من ${st.total}`)}</span><b dir="ltr">{(st.res?.score ?? st.score) || 0}</b></div>
      <div className="dueltime"><i style={{ width: `${pct}%` }} className={left <= 5 ? 'low' : ''} /></div>
      {q.q && <div className="qq"><QuestionText text={q.q} guard /></div>}
      {q.img && <img src={q.img} alt="" className="duelimg" />}
      <div className="duelopts">
        {(q.options || []).map((o, i) => {
          const cls = st.res ? (i === st.res.answer ? 'right' : i === st.picked ? 'wrong' : '') : '';
          return <button key={i} type="button" className={`btn ghost ${cls}`} disabled={!!st.res} onClick={() => pick(i)} dir="auto">{o}</button>;
        })}
      </div>
      {st.res && (
        <div className="duelres">
          <p><b>{st.res.ok ? `✓ +${st.res.points}` : st.picked == null ? t('Time is up', 'انتهى الوقت') : '✗'}</b>{st.res.explain ? <> · <span dir="auto">{st.res.explain}</span></> : null}</p>
          <button type="button" className="btn" onClick={next}>{st.res.done ? t('See my score', 'نتيجتي') : t('Next', 'التالي')}</button>
        </div>
      )}
    </div>
  );
}
