'use client';
import { useCallback } from 'react';
import Player from '@/components/Player';
import { useT } from '@/components/LangCtx';
import FunPlay from './FunPlay';

// The lesson video with its activities: a warm-up before it, stops inside it (YouTube), and games after it.
export default function FunWatch({ player, acts = [] }) {
  const t = useT();
  const before = acts.filter((a) => a.place === 'before');
  const during = acts.filter((a) => a.place === 'during' && a.at_sec !== null);
  const after = acts.filter((a) => a.place === 'after');
  const renderStop = useCallback((a) => <FunPlay a={a} />, []);
  const canStop = !!player.yt;
  const Block = ({ title, list }) => (list.length ? (
    <section className="funblock">
      <h3>⭐ {title}</h3>
      <div className="funlist">{list.map((a) => <FunPlay key={a.id} a={a} />)}</div>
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
