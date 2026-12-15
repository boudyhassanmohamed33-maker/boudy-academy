'use client';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/components/LangCtx';
import QuestionText, { ANTI_CHEAT } from '@/components/QuestionText';
import { Confetti } from '@/components/RequestButton';
import { makeLevel, newState, step, levelSpec, passDoor, THEME_LABEL } from '@/lib/quest/engine';
import { drawFrame, follow } from '@/lib/quest/draw';
import * as snd from '@/lib/quest/sound';
import { questBegin, questDoor, questAnswer, questClear, questLose } from '@/app/actions/quest';

// game questions: copying, cutting, the long-press menu and dragging are blocked (the answer buttons still work)
const stopCopy = (ev) => ev.preventDefault();
const NOCOPY = { onCopy: stopCopy, onCut: stopCopy, onContextMenu: stopCopy, onDragStart: stopCopy };

const STEP = 1 / 60;
const SOUND = { jump: 'jump', bounce: 'bounce', star: 'star', crack: 'crack', hurt: 'hurt', fall: 'fall', stomp: 'stomp', door: 'door' };

// BoUdy Quest for one world. The whole game runs in the browser; the server is asked only when the run starts,
// at each question door, when a level is finished and when the run is lost.
// preview: { made, start } for the team's "Try it" (nothing is saved, doors show a sample).
export default function QuestPlay({ world, best0 = 0, bestScore0 = 0, preview = null }) {
  const t = useT();
  const [phase, setPhase] = useState('intro');   // intro | loading | play | paused | door | level | over
  const [level, setLevel] = useState(1);
  const [info, setInfo] = useState({ title: null, theme: 'grass', difficulty: 1 });
  const [best, setBest] = useState(best0);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(bestScore0);
  const [won, setWon] = useState(0);
  const [door, setDoor] = useState(null);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState(null);
  const [over, setOver] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [muted, setMutedS] = useState(false);
  const wrapRef = useRef(null); const canvasRef = useRef(null); const imgRef = useRef(null);
  const game = useRef(null); const size = useRef({ dpr: 1, scale: 1, view: { w: 520, h: 400 }, cssW: 520, cssH: 400 });
  const keys = useRef({ left: false, right: false, jump: false });
  const made = useRef([]); const levelRef = useRef(1); const timer = useRef(null);

  useEffect(() => {
    setMutedS(snd.isMuted());
    const img = new Image(); img.src = '/boudy-avatar.png'; imgRef.current = img;
    return () => { snd.stopMusic(); clearTimeout(timer.current); };
  }, []);

  // the canvas fills the width; the height fits the phone's screen
  useEffect(() => {
    const fit = () => {
      const c = canvasRef.current; const w = wrapRef.current;
      if (!c || !w) return;
      const cssW = Math.max(280, w.clientWidth);
      const cssH = Math.round(Math.min(window.innerHeight * 0.62, Math.max(300, cssW * 0.72)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const scale = Math.max(0.6, Math.min(1.4, cssW / 560));
      c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr);
      c.style.height = `${cssH}px`;
      size.current = { dpr, scale, cssW, cssH, view: { w: cssW / scale, h: cssH / scale } };
      paint(0);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  function paint(dt) {
    const c = canvasRef.current; const g = game.current;
    if (!c || !g) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const s = size.current;
    ctx.setTransform(s.dpr * s.scale, 0, 0, s.dpr * s.scale, 0, 0);
    follow(g.cam, g.st, s.view, dt);
    drawFrame(ctx, g.st, g.cam, s.view, imgRef.current);
  }

  function load(n) {
    const spec = levelSpec(world, n, made.current);
    const L = makeLevel(spec.seed, spec.theme, spec.difficulty, spec.length);
    const st = newState(L);
    const v = size.current.view;
    game.current = { L, st, cam: { x: st.x - v.w * 0.38, y: st.y - v.h * 0.55 } };
    levelRef.current = n; setLevel(n);
    setInfo({ title: spec.title, theme: spec.theme, difficulty: spec.difficulty });
    snd.startMusic(spec.theme, n);
    paint(0);
  }

  async function start() {
    snd.unlock(); snd.sfx.tap();
    setErr(''); setOver(null); setDoor(null); setDone(null); setScore(0); setWon(0);
    keys.current = { left: false, right: false, jump: false };
    setPhase('loading');
    if (preview) { made.current = preview.made || []; load(Math.max(1, preview.start || 1)); setPhase('play'); return; }
    const r = await questBegin(world);
    if (r.error) { setErr(r.error); setPhase('intro'); return; }
    made.current = Array.isArray(r.data.levels) ? r.data.levels : [];
    setBest(r.data.best || 0);
    setBestScore(Number(r.data.best_score) || 0);
    load(1);
    setPhase('play');
  }

  // the game loop (only while playing)
  useEffect(() => {
    if (phase !== 'play') return undefined;
    let last = null; let acc = 0; let raf = 0;
    const tick = (now) => {
      const g = game.current;
      if (!g) return;
      const dt = last === null ? 0 : Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; acc += dt;
      let n = 0;
      while (acc >= STEP && n < 6) {
        step(g.st, keys.current, STEP); acc -= STEP; n++;
        for (const e of g.st.events) { if (SOUND[e]) snd.sfx[SOUND[e]](); }
        if (g.st.door !== null || g.st.won || g.st.lost) break;
      }
      paint(dt);
      if (g.st.door !== null) { atDoor(); return; }
      if (g.st.won) { atFlag(); return; }
      if (g.st.lost) { lost(g.st.lost); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const hide = () => { if (document.hidden) setPhase('paused'); };
    document.addEventListener('visibilitychange', hide);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', hide); };
  }, [phase]);

  // keyboard: arrows or A / D to move, space, arrow up or W to jump
  useEffect(() => {
    const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump' };
    const down = (e) => { const k = map[e.code]; if (!k || phase !== 'play') return; e.preventDefault(); keys.current[k] = true; };
    const up = (e) => { const k = map[e.code]; if (!k) return; keys.current[k] = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [phase]);

  async function atDoor() {
    keys.current = { left: false, right: false, jump: false };
    setPhase('door');
    if (preview) { setDoor({ sample: true }); return; }
    setDoor({ loading: true });
    const r = await questDoor(world);
    if (r.error) { endRun('error', { msg: r.error }); return; }
    if (r.data.lost) { endRun('late', {}, true); return; }
    if (!r.data.question) { passDoor(game.current.st); setDoor(null); setPhase('play'); return; }
    const secs = Math.max(1, Number(r.data.seconds) || 30);
    setDoor({ q: r.data.question, secs, until: Date.now() + secs * 1000 });
    setLeft(secs);
  }

  // the question's clock: at zero the answer is sent empty (and counts as late)
  useEffect(() => {
    if (phase !== 'door' || !door?.q || door.result) return undefined;
    const id = setInterval(() => {
      const s = Math.max(0, Math.ceil((door.until - Date.now()) / 1000));
      setLeft(s);
      if (s <= 0) { clearInterval(id); answer(null); }
    }, 250);
    return () => clearInterval(id);
  }, [phase, door]);

  async function answer(pick) {
    if (busy || !door?.q || door.result) return;
    snd.unlock();
    setBusy(true);
    const r = await questAnswer(world, door.q.id, pick);
    setBusy(false);
    if (r.error) { endRun('error', { msg: r.error }); return; }
    if (r.data.ok) {
      snd.sfx.right();
      const pts = Number(r.data.points) || 0; const fun = Number(r.data.fun) || 0;
      setScore(Number(r.data.score) || 0);
      setBestScore((b) => Math.max(b, Number(r.data.best_score) || 0));
      if (fun > 0) setWon((w) => w + fun);
      setDoor({ ...door, picked: pick, result: { ok: true, explain: r.data.explain || null, pts, fun } });
      return;
    }
    snd.sfx.wrong();
    if (r.data.score !== undefined) setScore(Number(r.data.score) || 0);
    endRun(r.data.late || pick === null ? 'late' : 'wrong', { q: door.q, picked: pick, answer: r.data.answer, explain: r.data.explain }, true);
  }

  function goOn() {
    snd.sfx.tap();
    passDoor(game.current.st);
    setDoor(null);
    setPhase('play');
  }

  async function atFlag() {
    snd.sfx.win();
    const n = levelRef.current;
    setPhase('level');
    if (!preview) {
      const r = await questClear(world, n);
      if (r.error) { endRun('error', { msg: r.error }); return; }
      setBest((b) => Math.max(b, Number(r.data.best) || 0));
      if (r.data.score !== undefined) setScore(Number(r.data.score) || 0);
    }
    setDone({ n });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => next(n + 1), 2400);
  }
  function next(n) {
    clearTimeout(timer.current);
    if (levelRef.current >= n) return;
    setDone(null); load(n); setPhase('play');
  }

  async function lost(why) {
    endRun(why, {});
  }
  async function endRun(why, extra, told = false) {
    clearTimeout(timer.current);
    if (why !== 'wrong' && why !== 'late') snd.sfx.lose(); else setTimeout(() => snd.sfx.lose(), 300);
    snd.stopMusic();
    setDoor(null);
    setOver({ why, n: levelRef.current, ...extra });
    setPhase('over');
    if (!preview && !told && why !== 'error') {
      const r = await questLose(world);
      if (r.data?.best !== undefined) setBest(Number(r.data.best) || 0);
      if (r.data?.best_score !== undefined) setBestScore(Number(r.data.best_score) || 0);
    }
  }

  function toggleMute() { const m = snd.setMuted(!muted); setMutedS(m); if (!m) snd.unlock(); }
  const hold = (k, v) => (e) => { e.preventDefault(); if (v) { snd.unlock(); try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* old browsers */ } } keys.current[k] = v; };
  const pad = (k, label, txt) => (
    <button type="button" className={`qbtn ${k}`} aria-label={label}
      onPointerDown={hold(k, true)} onPointerUp={hold(k, false)} onPointerCancel={hold(k, false)} onLostPointerCapture={() => { keys.current[k] = false; }}
      onContextMenu={(e) => e.preventDefault()}>{txt}</button>
  );
  const th = THEME_LABEL[info.theme] || THEME_LABEL.grass;
  const why = over && {
    fall: t('You fell!', 'سقطت!'),
    fire: t('You touched the fire!', 'لمست النار!'),
    enemy: t('An enemy caught you!', 'أمسك بك أحد الأعداء!'),
    wrong: t('Wrong answer.', 'إجابة غير صحيحة.'),
    late: t('Time is up.', 'انتهى الوقت.'),
    error: t('The game stopped.', 'توقفت اللعبة.'),
  }[over.why];

  return (
    <div className="quest" dir="ltr">
      <div className="qhud">
        <span className="qlvl"><b>{t('Level', 'المستوى')} {level}</b>{info.title ? <> · <span dir="auto">{info.title}</span></> : null}</span>
        <span className="qtheme" title={t(th[1], th[2])}>{th[0]} <span className="qhide">{t(th[1], th[2])}</span></span>
        {!preview && <span className="qscore" title={t('Score this run', 'نتيجة هذه المحاولة')}>🎯 {score}</span>}
        {!preview && <span title={t('Your best score', 'أعلى نتيجة لك')}>🏆 {bestScore}</span>}
        <button type="button" className="qmute" onClick={toggleMute} aria-pressed={muted} aria-label={muted ? t('Sound on', 'تشغيل الصوت') : t('Sound off', 'كتم الصوت')}>{muted ? '🔇' : '🔊'}</button>
      </div>
      <div className="qstage" ref={wrapRef}>
        <canvas ref={canvasRef} className="qcanvas" aria-label={t('BoUdy Quest game', 'لعبة تحدّي BoUdy')} role="img" />

        {(phase === 'intro' || phase === 'loading') && (
          <div className="qover" dir="auto">
            <img src="/boudy-avatar.png" alt="" className="qface" />
            <h3>{t('BoUdy Quest', 'تحدّي BoUdy')}</h3>
            <ul className="qhow">
              <li>{t('Jump from platform to platform up to the flag. Each level is longer and harder, with no end.', 'اقفز من منصة إلى منصة حتى العلم. كل مستوى أطول وأصعب من الذي قبله، بلا نهاية.')}</li>
              <li>{t('At each question door the game stops: answer before the time runs out. Your score comes from right answers, and fast answers get more.', 'عند كل باب أسئلة تتوقف اللعبة: أجب قبل انتهاء الوقت. نتيجتك من الإجابات الصحيحة، والإجابة الأسرع تأخذ نقاطًا أكثر.')}</li>
              <li>{t('A fall, fire, an enemy, or a wrong or late answer sends you back to level 1.', 'السقوط أو النار أو الأعداء أو الإجابة الخاطئة أو المتأخرة تعيدك إلى المستوى 1.')}</li>
              <li>{t('Land on top of an enemy to knock it out. Ice slides, wooden planks break, clouds bounce.', 'اهبط فوق العدو لتهزمه. الجليد ينزلق، والألواح الخشبية تنكسر، والسحب تقفز بك.')}</li>
            </ul>
            <p className="small qkeys">{t('Keys: ← → to move, Space to jump. Phone: the buttons under the game.', 'الأزرار: ← → للحركة والمسافة للقفز. على الهاتف: الأزرار أسفل اللعبة.')}</p>
            {err && <p className="err">{err}</p>}
            <button type="button" className="btn" onClick={start} disabled={phase === 'loading'}>{phase === 'loading' ? t('Starting…', 'جارٍ البدء…') : preview ? t('Try it', 'جرّب') : t('Start from level 1', 'ابدأ من المستوى 1')}</button>
          </div>
        )}

        {phase === 'paused' && (
          <div className="qover" dir="auto">
            <h3>{t('Paused', 'متوقفة مؤقتًا')}</h3>
            <button type="button" className="btn" onClick={() => { snd.unlock(); setPhase('play'); }}>{t('Continue', 'متابعة')}</button>
          </div>
        )}

        {phase === 'door' && door && (
          <div className="qover qdoor" dir="auto" role="dialog" aria-modal="true" aria-label={t('Question', 'سؤال')}>
            {door.loading && <p>{t('Opening the door…', 'جارٍ فتح الباب…')}</p>}
            {door.sample && (
              <>
                <h3>🚪 {t('Question door', 'باب الأسئلة')}</h3>
                <p>{t('Here a student gets a question from the bank, with a time limit.', 'هنا يظهر للطالب سؤال من بنك الأسئلة بوقت محدد.')}</p>
                <button type="button" className="btn" onClick={goOn}>{t('Continue', 'متابعة')}</button>
              </>
            )}
            {door.q && (
              <div className="qguard nocopy" {...NOCOPY}>
                <div className="qtimer" aria-live="polite">
                  <span style={{ width: `${Math.max(0, Math.min(100, (left / door.secs) * 100))}%` }} className={left <= 5 ? 'low' : ''} />
                  <b>{door.result ? '✓' : `${left}s`}</b>
                </div>
                {door.q.imgUrl && <img src={door.q.imgUrl} alt={t('Question picture', 'صورة السؤال')} className="qqimg" />}
                {door.q.q
                  ? <div className="qq"><QuestionText text={door.q.q} guard /></div>
                  : <div className="acx-t" lang="zh" dir="ltr" aria-hidden="true">{ANTI_CHEAT}</div>}
                <div className="qopts">
                  {(door.q.options || []).map((o, i) => (
                    <button key={i} type="button" className={`qopt ${door.picked === i && door.result?.ok ? 'ok' : ''}`}
                      disabled={busy || !!door.result} onClick={() => answer(i)}>{o}</button>
                  ))}
                </div>
                {door.result?.ok && (
                  <div className="qright">
                    <b>{t('Right! Keep going.', 'إجابة صحيحة! استمر.')}</b>
                    {door.result.pts > 0 && <p className="qpts">+{door.result.pts} {t('to your score', 'لنتيجتك')}{door.result.fun > 0 ? <small> · {t(`+${door.result.fun} shop points`, `+${door.result.fun} نقطة في المتجر`)}</small> : null}</p>}
                    {door.result.explain && <p className="small">{door.result.explain}</p>}
                    <button type="button" className="btn" onClick={goOn} autoFocus>{t('Continue', 'متابعة')}</button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {phase === 'level' && (
          <div className="qover qwin" dir="auto">
            <Confetti />
            <h3>{t(`Level ${done?.n ?? level} done!`, `أنهيت المستوى ${done?.n ?? level}!`)}</h3>
            {!preview && <p className="qpts">{t(`Score so far: ${score}`, `نتيجتك حتى الآن: ${score}`)}</p>}
            {done && <button type="button" className="btn" onClick={() => next(done.n + 1)}>{t('Next level', 'المستوى التالي')}</button>}
          </div>
        )}

        {phase === 'over' && over && (
          <div className="qover qlost" dir="auto">
            <h3>{why}</h3>
            {over.q && Number.isInteger(over.answer) && (
              <div className="qfix">
                {over.q.imgUrl && <img src={over.q.imgUrl} alt="" className="qqimg sm" />}
                {over.q.q && <p className="qq small">{over.q.q}</p>}
                <p className="small">{t('The right answer:', 'الإجابة الصحيحة:')} <b>{over.q.options?.[over.answer]}</b></p>
                {over.explain && <p className="small mut">{over.explain}</p>}
              </div>
            )}
            {over.msg && <p className="small">{over.msg}</p>}
            {!preview && <p className="qpts">{t(`Your score: ${score}`, `نتيجتك: ${score}`)}</p>}
            <p>{t(`You reached level ${over.n}.`, `وصلت إلى المستوى ${over.n}.`)}{!preview && <> {t(`Your best score: ${bestScore} (best level ${best}).`, `أعلى نتيجة لك: ${bestScore} (أعلى مستوى ${best}).`)}</>}{won > 0 && <> {t(`Shop points this run: ${won}.`, `نقاط المتجر في هذه المحاولة: ${won}.`)}</>}</p>
            <button type="button" className="btn" onClick={start}>{t('Play again from level 1', 'العب من جديد من المستوى 1')}</button>
          </div>
        )}
      </div>
      <div className="qpad" aria-label={t('Game buttons', 'أزرار اللعبة')}>
        <div>{pad('left', t('Move left', 'تحرك لليسار'), '◀')}{pad('right', t('Move right', 'تحرك لليمين'), '▶')}</div>
        {pad('jump', t('Jump', 'اقفز'), '⤒')}
      </div>
    </div>
  );
}
