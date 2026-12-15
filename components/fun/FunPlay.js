'use client';
import { useState, useTransition } from 'react';
import { answerFun } from '@/app/actions/fun';
import { Confetti } from '@/components/RequestButton';
import { useT } from '@/components/LangCtx';
import { KIND_LABEL } from '@/lib/fun';
import Lab from './Labs';

// One activity (question, game or lab). The answer is checked on the server; the first try earns the points.
export default function FunPlay({ a, preview = false }) {
  const t = useT();
  const d = a.data || {};
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [party, setParty] = useState(false);
  const [pending, start] = useTransition();
  const [pick, setPick] = useState(null);
  const [rights, setRights] = useState(() => (d.lefts || []).map(() => ''));
  const [line, setLine] = useState([]);
  const [text, setText] = useState('');
  const send = (answer) => start(async () => {
    setErr('');
    const r = await answerFun(a.id, answer).catch(() => null);
    if (!r?.ok) { setErr(t('Could not check the answer. Please try again.', 'تعذر التحقق من الإجابة، حاول مرة أخرى.')); return; }
    setRes(r);
    if (r.correct) { setParty(true); setTimeout(() => setParty(false), 1500); }
  });
  const again = () => { setRes(null); setPick(null); setRights((d.lefts || []).map(() => '')); setLine([]); setText(''); };
  const sol = res?.solution || {};
  const words = d.words || [];
  const left = words.map((w, i) => i).filter((i) => !line.includes(i));
  const status = res
    ? <div className={`funres ${res.correct ? 'ok' : 'bad'}`} role="status">
        {res.correct ? <>✓ {t('Correct!', 'إجابة صحيحة!')}{res.points > 0 ? <b className="funpts"> +{res.points} 🔥</b> : null}</> : <>✗ {t('Not quite.', 'ليست صحيحة.')}</>}
        {!res.correct && a.kind === 'order' && sol.sentence ? <> {t('The sentence:', 'الجملة:')} <b dir="auto">{sol.sentence}</b></> : null}
        {!res.correct && a.kind === 'spell' && sol.word ? <> {t('The word:', 'الكلمة:')} <b dir="ltr">{sol.word}</b></> : null}
        {!res.correct && a.kind === 'truefalse' ? <> {t('The answer is', 'الإجابة')} <b>{sol.answer ? t('True', 'صح') : t('False', 'خطأ')}</b></> : null}
        {a.kind !== 'lab' && <button type="button" className="btn sm ghost" onClick={again}>{t('Try again (practice)', 'حاول مرة أخرى (تدريب)')}</button>}
      </div>
    : null;
  return (
    <div className={`funcard k-${a.kind}`}>
      {party && <Confetti />}
      <div className="funhead">
        <span className="tag">{t(...(KIND_LABEL[a.kind] || ['Activity', 'نشاط']))}</span>
        {a.title ? <b>{a.title}</b> : null}
        {a.points > 0 && <span className="funpts small">{a.done ? (a.correct ? `✓ ${t('streaks won', 'تم كسب الاستريكات')}` : t('answered', 'تمت الإجابة')) : `🔥 ${a.points}`}</span>}
        {preview && <span className="tag or">{t('Preview (nothing is saved)', 'معاينة (لا يُحفظ شيء)')}</span>}
      </div>

      {a.kind === 'quiz' && (
        <>
          <p className="funq" dir="auto">{d.q}</p>
          <div className="funopts">
            {(d.options || []).map((o, i) => {
              const cls = res ? (i === sol.answer ? 'right' : i === pick ? 'wrong' : '') : '';
              return <button key={i} type="button" className={`funopt ${cls}`} disabled={pending || !!res} onClick={() => { setPick(i); send({ pick: String(i) }); }} dir="auto">{o}</button>;
            })}
          </div>
        </>
      )}

      {a.kind === 'truefalse' && (
        <>
          <p className="funq" dir="auto">{d.q}</p>
          <div className="funopts two">
            {[['true', t('True', 'صح')], ['false', t('False', 'خطأ')]].map(([v, label]) => (
              <button key={v} type="button" className={`funopt ${res && String(sol.answer) === v ? 'right' : res && pick === v ? 'wrong' : ''}`} disabled={pending || !!res} onClick={() => { setPick(v); send({ pick: v }); }}>{label}</button>
            ))}
          </div>
        </>
      )}

      {a.kind === 'match' && (
        <>
          <p className="funq">{t('Match each item with its pair.', 'صل كل عنصر بما يناسبه.')}</p>
          <div className="funmatch">
            {(d.lefts || []).map((l, i) => (
              <div key={i} className="funpair">
                <span dir="auto">{l}</span>
                <select value={rights[i]} disabled={!!res} onChange={(e) => setRights((r) => r.map((x, j) => (j === i ? e.target.value : x)))} className={res ? (rights[i] === sol.rights?.[i] ? 'right' : 'wrong') : ''}>
                  <option value="">…</option>
                  {(d.rights || []).map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                {res && rights[i] !== sol.rights?.[i] ? <span className="small" dir="auto">→ {sol.rights?.[i]}</span> : null}
              </div>
            ))}
          </div>
          {!res && <button type="button" className="btn sm" disabled={pending || rights.some((x) => !x)} onClick={() => send({ rights })}>{t('Check', 'تحقق')}</button>}
        </>
      )}

      {a.kind === 'order' && (
        <>
          <p className="funq">{d.hint || t('Tap the words in the right order.', 'اضغط الكلمات بالترتيب الصحيح.')}</p>
          <div className="funline" dir="auto">{line.length ? line.map((i, k) => <button key={k} type="button" className="funword on" disabled={!!res} onClick={() => setLine((l) => l.filter((x) => x !== i))}>{words[i]}</button>) : <span className="mut small">…</span>}</div>
          <div className="funwords" dir="auto">{left.map((i) => <button key={i} type="button" className="funword" disabled={!!res} onClick={() => setLine((l) => [...l, i])}>{words[i]}</button>)}</div>
          {!res && <button type="button" className="btn sm" disabled={pending || left.length > 0} onClick={() => send({ text: line.map((i) => words[i]).join(' ') })}>{t('Check', 'تحقق')}</button>}
        </>
      )}

      {a.kind === 'spell' && (
        <>
          <p className="funq" dir="auto">{d.hint || t('Spell the word.', 'اكتب الكلمة بالتهجئة الصحيحة.')} <span className="small mut">({t(`${d.len} letters`, `${d.len} حروف`)})</span></p>
          <form className="funspell" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }); }}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={40} dir="ltr" disabled={!!res} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={'_ '.repeat(Math.min(d.len || 0, 20)).trim()} />
            {!res && <button className="btn sm" disabled={pending || !text.trim()}>{t('Check', 'تحقق')}</button>}
          </form>
        </>
      )}

      {a.kind === 'lab' && (
        <>
          {d.note ? <p className="funq" dir="auto">{d.note}</p> : null}
          <Lab lab={d.lab} />
          {!res && <button type="button" className="btn sm" disabled={pending} onClick={() => send({})}>{t('I tried it', 'جرّبته')}</button>}
        </>
      )}

      {status}
      {err && <p className="err small" role="alert">{err}</p>}
    </div>
  );
}
