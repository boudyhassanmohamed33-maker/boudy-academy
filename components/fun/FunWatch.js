'use client';
import { useCallback } from 'react';
import Player from '@/components/Player';
import { useT } from '@/components/LangCtx';
import FunPlay from './FunPlay';
import FunStop from './FunStop';
import SafeFun from './SafeFun';

// The lesson video with its activities: a warm-up before it, stops inside it (YouTube), and games after it.
export default function FunWatch({ player, acts = [] }) {
  const t = useT();
  // round 32: only well-formed activities; a stop needs a time of at least 1 second (one at 0:00 would stop the
  // video before it starts)
  const ok = (acts || []).filter((a) => a && typeof a === 'object' && a.id && a.kind);
  const before = ok.filter((a) => a.place === 'before');
  const during = ok.filter((a) => a.place === 'during' && Number.isFinite(Number(a.at_sec)) && Number(a.at_sec) >= 1)
    .map((a) => ({ ...a, at_sec: Number(a.at_sec) }));
  const after = ok.filter((a) => a.place === 'after' || (a.place === 'during' && !(Number(a.at_sec) >= 1)));
  const renderStop = useCallback((a, ctl) => (
    <SafeFun key={a.id} fallback={<button type="button" className="btn" onClick={ctl.done}>{t('Continue the video ▶', 'تابع الفيديو ▶')}</button>}>
      {a.kind === 'quiz' ? <FunStop a={a} done={ctl.done} rewind={ctl.rewind} /> : <><FunPlay a={a} /><button type="button" className="btn" onClick={ctl.done}>{t('Continue the video ▶', 'تابع الفيديو ▶')}</button></>}
    </SafeFun>
  ), [t]);
  const canStop = !!player.yt;
  const Block = ({ title, list }) => (list.length ? (
    <section className="funblock">
      <h3>⭐ {title}</h3>
      <div className="funlist">{list.map((a) => <SafeFun key={a.id}><FunPlay a={a} /></SafeFun>)}</div>
    </section>
  ) : null);
  return (
    <>
      <Block title={t('Warm-up before the lesson', 'تمهيد قبل الشرح')} list={before} />
      <Player {...player} stops={canStop ? during : undefined} renderStop={canStop ? renderStop : undefined} />
      {canStop && during.length > 0 && <p className="small mut" style={{ marginTop: 6 }}>⭐ {t(`The video stops ${during.length} time(s) for a quick question.`, `يتوقف الفيديو ${during.length} مرة لسؤال سريع.`)}</p>}
      {!canStop && <Block title={t('Questions from inside the lesson', 'أسئلة من داخل الشرح')} list={during} />}
      <Block title={t('Games and practice after the lesson', 'ألعاب وتدريب بعد الشرح')} list={after} />
    </>
  );
}
