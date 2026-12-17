'use client';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/components/LangCtx';
import QuestionText, { ANTI_CHEAT } from '@/components/QuestionText';
import { Confetti } from '@/components/RequestButton';
import { makeLevel, newState, step, levelSpec, passDoor, THEME_LABEL, powerOn, powerLeft } from '@/lib/quest/engine';
import { drawFrame, follow } from '@/lib/quest/draw';
import * as snd from '@/lib/quest/sound';
import { questBegin, questDoor, questAnswer, questClear, questLose, questLeave, questPracticeBegin, questPracticeDoor, questPracticeAnswer } from '@/app/actions/quest';

// game questions: copying, cutting, the long-press menu and dragging are blocked (the answer buttons still work)
const stopCopy = (ev) => ev.preventDefault();
const NOCOPY = { onCopy: stopCopy, onCut: stopCopy, onContextMenu: stopCopy, onDragStart: stopCopy };

const STEP = 1 / 60;
// the academy messages in the free game: each one shows once on this phone or browser, and stays at least WAIT seconds
const SEEN_KEY = 'baQuestSeen';
const WAIT = 30;
const seenList = () => { try { const v = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const markSeen = (key) => { try { const v = seenList(); if (!v.includes(key)) localStorage.setItem(SEEN_KEY, JSON.stringify([...v, key].slice(-200))); } catch { /* private mode */ } };
const SOUND = { jump: 'jump', bounce: 'bounce', star: 'star', crack: 'crack', hurt: 'hurt', fall: 'fall', stomp: 'stomp', door: 'door', power: 'power', zap: 'zap', powerEnd: 'powerEnd', dash: 'dash', slide: 'slide', swing: 'swing', smash: 'smash' };

// BoUdy Quest for one world. The whole game runs in the browser; the server is asked only when the run starts,
// at each question door, when a level is finished and when the run is lost.
// preview: { made, start } for the team's "Try it" (nothing is saved, doors show a sample).
// level0: the level the student goes on from (a loss sends them back to the start of the same level).
// trial: the free run of a student with no course (no questions, not ranked): a few lives, no level limit, until he leaves.
// pitch: the academy messages shown in the free game ({ kind, text, key }), one at a question door, each only once on
//   this phone or browser. The door stays closed for 30 seconds (counted only while the page is open), then «كمّل اللعب».
// The game fills the whole screen while it runs (a real full screen where the browser allows it), with ✕ to leave it.
// onTrialEnd: called when the free game ends.
// guest: { lives } for a visitor who is not signed in: the same free game, played only in the browser (nothing is sent).
// practice: the admin team tries the real game (real levels, doors and questions) and nothing is saved anywhere.
// joinHref: where "Join the draw" goes (the paid entry). coursesHref: where "Browse courses" goes.
export default function QuestPlay({ world, best0 = 0, bestScore0 = 0, level0 = 1, trial = false, preview = null, pitch = [], onTrialEnd = null,
  guest = null, practice = false, joinHref = '#join', coursesHref = null }) {
  const t = useT();
  const free = (trial || !!guest) && !preview;
  const local = !!preview || !!guest;
  const [phase, setPhase] = useState('intro');   // intro | loading | play | paused | door | level | over
  const [pw, setPw] = useState(null);   // the power on now: { kind, left } (seconds)
  const pwRef = useRef('');
  const [level, setLevel] = useState(Math.max(1, level0));
  const [from, setFrom] = useState(Math.max(1, level0));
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
  const [lives, setLives] = useState(0);
  const [full, setFull] = useState(false);
  const [wait, setWait] = useState(0);
  const rootRef = useRef(null); const hudRef = useRef(null); const padRef = useRef(null); const fsOn = useRef(false); const fitRef = useRef(null);
  const lvlScore = useRef(0);
  const wrapRef = useRef(null); const canvasRef = useRef(null); const imgRef = useRef(null);
  const game = useRef(null); const size = useRef({ dpr: 1, scale: 1, view: { w: 520, h: 400 }, cssW: 520, cssH: 400 });
  const keys = useRef({ left: false, right: false, jump: false, dash: false, slide: false, hit: false });
  const made = useRef([]); const levelRef = useRef(1); const timer = useRef(null);

  useEffect(() => {
    setMutedS(snd.isMuted());
    const img = new Image(); img.src = '/boudy-avatar.png'; imgRef.current = img;
    return () => { snd.stopMusic(); clearTimeout(timer.current); };
  }, []);

  // the canvas fills the width; the height fits the phone's screen
  useEffect(() => {
    const fit = () => {
      const c = canvasRef.current; const w = wrapRef.current; const r = rootRef.current;
      if (!c || !w) return;
      const cssW = Math.max(280, w.clientWidth);
      const vh = window.visualViewport?.height || window.innerHeight;
      // full screen: everything between the top bar and the buttons; in the page: fits the phone's screen
      const cssH = r && r.classList.contains('qfull')
        ? Math.max(220, Math.round((r.clientHeight || vh) - (hudRef.current?.offsetHeight || 0) - (padRef.current?.offsetHeight || 0)))
        : Math.round(Math.min(vh * 0.62, Math.max(300, cssW * 0.72)));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const scale = Math.max(0.6, Math.min(1.4, cssW / 560));
      c.width = Math.round(cssW * dpr); c.height = Math.round(cssH * dpr);
      c.style.height = `${cssH}px`;
      size.current = { dpr, scale, cssW, cssH, view: { w: cssW / scale, h: cssH / scale } };
      paint(0);
    };
    fitRef.current = fit;
    fit();
    window.addEventListener('resize', fit);
    window.visualViewport?.addEventListener('resize', fit);
    return () => { window.removeEventListener('resize', fit); window.visualViewport?.removeEventListener('resize', fit); };
  }, []);

  // full screen: the page behind stops scrolling, and the canvas is measured again
  useEffect(() => {
    document.documentElement.classList.toggle('qlock', full);
    const id = requestAnimationFrame(() => fitRef.current?.());
    const id2 = setTimeout(() => fitRef.current?.(), 250);
    return () => { cancelAnimationFrame(id); clearTimeout(id2); };
  }, [full]);
  useEffect(() => () => document.documentElement.classList.remove('qlock'), []);
  // leaving the browser's full screen (Esc or the phone's back gesture) also leaves the game's full screen
  useEffect(() => {
    const ch = () => {
      const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (on) { fsOn.current = true; return; }
      if (fsOn.current) { fsOn.current = false; closeFull(false); }
    };
    document.addEventListener('fullscreenchange', ch); document.addEventListener('webkitfullscreenchange', ch);
    return () => { document.removeEventListener('fullscreenchange', ch); document.removeEventListener('webkitfullscreenchange', ch); };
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

  // the next academy fact: a different one each time, round the list from a random place
  // the next academy message this student has not read yet (none once all are read)
  function nextFact() {
    if (!pitch.length) return null;
    const seen = seenList();
    const list = pitch.map((x) => (typeof x === 'string' ? { kind: 'academy', text: x, key: `s:${x.slice(0, 40)}` } : x)).filter((x) => x && x.text);
    return list.find((x) => !seen.includes(x.key)) || null;
  }

  // full screen: the page area (works everywhere) plus the browser's real full screen where allowed (not on iPhone)
  function openFull() {
    setFull(true);
    const el = rootRef.current;
    try {
      const go = el?.requestFullscreen || el?.webkitRequestFullscreen;
      const p = go ? go.call(el, { navigationUI: 'hide' }) : null;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* not allowed here: the page area is enough */ }
  }
  function closeFull(exitBrowser = true) {
    setFull(false);
    setPhase((ph) => (ph === 'play' ? 'paused' : ph));
    if (exitBrowser && (document.fullscreenElement || document.webkitFullscreenElement)) {
      try { const p = (document.exitFullscreen || document.webkitExitFullscreen).call(document); if (p && typeof p.catch === 'function') p.catch(() => {}); } catch { /* already out */ }
    }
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
    if (!full) openFull();
    setErr(''); setOver(null); setDoor(null); setDone(null); setScore(0); setWon(0);
    keys.current = { left: false, right: false, jump: false, dash: false, slide: false, hit: false };
    setPhase('loading');
    if (preview) { made.current = preview.made || []; load(Math.max(1, preview.start || 1)); setPhase('play'); return; }
    if (guest) { made.current = []; setLives(Math.max(1, Number(guest.lives) || 3)); load(1); setPhase('play'); return; }
    if (practice) {
      const p = await questPracticeBegin(world);
      if (p.error) { setErr(p.error); setPhase('intro'); return; }
      made.current = Array.isArray(p.data.levels) ? p.data.levels : [];
      lvlScore.current = 0;
      load(Math.max(1, from || 1));
      setPhase('play');
      return;
    }
    const r = await questBegin(world);
    if (r.error) { setErr(r.error); setPhase(r.used ? 'used' : 'intro'); return; }
    made.current = Array.isArray(r.data.levels) ? r.data.levels : [];
    if (r.data.trial) setLives(Number(r.data.lives) || 0);
    setBest(r.data.best || 0);
    setBestScore(Number(r.data.best_score) || 0);
    setScore(Number(r.data.score) || 0);
    load(Math.max(1, Number(r.data.level) || 1));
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
      const pk = powerOn(g.st); const key = pk ? `${pk}:${powerLeft(g.st)}:${g.st.power?.used || 0}` : '';
      if (key !== pwRef.current) { pwRef.current = key; setPw(pk ? { kind: pk, left: powerLeft(g.st), used: g.st.power?.used || 0 } : null); }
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

  // keyboard: arrows or A / D to move, space, arrow up or W to jump, Shift or K to dash, arrow down or S to slide, J or X to punch
  useEffect(() => {
    const map = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'jump', ArrowUp: 'jump', KeyW: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash', ArrowDown: 'slide', KeyS: 'slide', KeyJ: 'hit', KeyX: 'hit' };
    const down = (e) => {
      if (e.code === 'Escape' && full && !(document.fullscreenElement || document.webkitFullscreenElement)) { closeFull(); return; }
      const k = map[e.code]; if (!k || phase !== 'play') return; e.preventDefault(); keys.current[k] = true;
    };
    const up = (e) => { const k = map[e.code]; if (!k) return; keys.current[k] = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [phase, full]);

  async function atDoor() {
    keys.current = { left: false, right: false, jump: false, dash: false, slide: false, hit: false };
    setPhase('door');
    if (preview) { setDoor({ sample: true }); return; }
    if (guest) { snd.sfx.door(); openDoorMsg(); return; }
    setDoor({ loading: true });
    const r = practice ? await questPracticeDoor(world, levelRef.current) : await questDoor(world);
    if (r.error) { endRun('error', { msg: r.error }); return; }
    if (r.data.lost) { if (r.data.score !== undefined) setScore(Number(r.data.score) || 0); endRun('late', { back: r.data.level }, true); return; }
    if (r.data.trial) { snd.sfx.door(); openDoorMsg(); return; }
    if (!r.data.question) { passDoor(game.current.st); setDoor(null); setPhase('play'); return; }
    const secs = Math.max(1, Number(r.data.seconds) || 30);
    setDoor({ q: r.data.question, secs, until: Date.now() + secs * 1000 });
    setLeft(secs);
  }

  // a door in the free game: the next unread academy message, and the door stays shut for WAIT seconds
  function openDoorMsg() {
    const line = nextFact();
    setWait(line ? WAIT : 0);
    setDoor({ trial: true, line });
  }
  // the wait counts only while the page is on screen, so the message is really in front of the student
  useEffect(() => {
    if (phase !== 'door' || !door?.trial || !door.line) return undefined;
    const id = setInterval(() => {
      if (document.hidden) return;
      setWait((w) => {
        const v = Math.max(0, w - 1);
        if (v === 0) { clearInterval(id); markSeen(door.line.key); }
        return v;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [phase, door]);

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
    const r = practice ? await questPracticeAnswer(world, door.q.id, pick) : await questAnswer(world, door.q.id, pick);
    setBusy(false);
    if (r.error) { endRun('error', { msg: r.error }); return; }
    if (r.data.ok && practice) {
      // the practice score is worked out here the same way as the real one, and saved nowhere
      snd.sfx.right();
      const secsLeft = Math.max(0, (door.until - Date.now()) / 1000);
      const pts = 10 + Math.round(5 * Math.min(1, secsLeft / Math.max(1, door.secs))) + Math.min(Math.max(levelRef.current - 1, 0), 10);
      const v = score + pts;
      setScore(v); setBestScore((b) => Math.max(b, v));
      setDoor({ ...door, picked: pick, result: { ok: true, explain: r.data.explain || null, pts, fun: 0 } });
      return;
    }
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
    if (practice) setScore(lvlScore.current);
    else if (r.data.score !== undefined) setScore(Number(r.data.score) || 0);
    endRun(r.data.late || pick === null ? 'late' : 'wrong', { q: door.q, picked: pick, answer: r.data.answer, explain: r.data.explain, back: r.data.level }, true);
  }

  function goOn() {
    if (door?.trial && door.line && wait > 0) return;
    snd.sfx.tap();
    passDoor(game.current.st);
    setDoor(null);
    setPhase('play');
  }

  async function atFlag() {
    snd.sfx.win();
    const n = levelRef.current;
    setPhase('level');
    if (practice) { lvlScore.current = score; setBest((b) => Math.max(b, n)); }
    if (!local && !practice) {
      const r = await questClear(world, n);
      if (r.error) { endRun('error', { msg: r.error }); return; }
      if (r.data.trial_done) { endRun('trialdone', {}, true); onTrialEnd?.(); return; }
      setBest((b) => Math.max(b, Number(r.data.best) || 0));
      if (r.data.score !== undefined) setScore(Number(r.data.score) || 0);
    }
    setDone({ n });
    clearTimeout(timer.current);
    // the free game waits on the level screen (it carries the invitation to the draw); the real game goes on by itself
    if (!free) timer.current = setTimeout(() => next(n + 1), 2400);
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
    const n = levelRef.current;
    setOver({ why, n, ...extra });
    setFrom(trial || why === 'trialdone' ? 1 : Math.max(1, Number(extra.back) || n));
    setPhase('over');
    if (practice) { setScore(lvlScore.current); return; }
    if (guest) {
      // the visitor's free game: the lives are counted here, in the browser
      if (why === 'error') return;
      const v = Math.max(0, lives - 1);
      setLives(v);
      if (v > 0) setOver((o) => ({ ...o, life: true, lives: v }));
      return;
    }
    if (!preview && !told && why !== 'error') {
      const r = await questLose(world);
      if (trial) {
        // the free game: a life is used and the same level starts again, the last life ends it
        if (r.data && r.data.trial_done === false && Number(r.data.lives) > 0) {
          setLives(Number(r.data.lives)); setOver((o) => ({ ...o, life: true, lives: Number(r.data.lives) }));
        } else { setLives(0); onTrialEnd?.(); }
        return;
      }
      if (r.data?.best !== undefined) setBest(Number(r.data.best) || 0);
      if (r.data?.best_score !== undefined) setBestScore(Number(r.data.best_score) || 0);
      if (r.data?.score !== undefined) setScore(Number(r.data.score) || 0);
      if (r.data?.level !== undefined) setFrom(Math.max(1, Number(r.data.level) || 1));
    }
  }

  // the free game: the same level again after losing a life
  function resume() {
    snd.unlock(); snd.sfx.tap();
    const n = levelRef.current;
    setOver(null); setDoor(null); keys.current = { left: false, right: false, jump: false, dash: false, slide: false, hit: false };
    load(n); setPhase('play');
  }
  async function leave() {
    clearTimeout(timer.current);
    closeFull();
    snd.stopMusic();
    setDoor(null);
    setPhase('left');
    if (!guest) await questLeave(world);
    onTrialEnd?.();
  }

  function toggleMute() { const m = snd.setMuted(!muted); setMutedS(m); if (!m) snd.unlock(); }
  const hold = (k, v) => (e) => { e.preventDefault(); if (v) { snd.unlock(); try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* old browsers */ } } keys.current[k] = v; };
  const pad = (k, label, txt) => (
    <button type="button" className={`qbtn ${k}`} aria-label={label}
      onPointerDown={hold(k, true)} onPointerUp={hold(k, false)} onPointerCancel={hold(k, false)} onLostPointerCapture={() => { keys.current[k] = false; }}
      onContextMenu={(e) => e.preventDefault()}>{txt}</button>
  );
  const th = THEME_LABEL[info.theme] || THEME_LABEL.grass;
  const POWERS = {
    clone: ['👥', t('BoUdy mirrors', 'مرايا BoUdy'), t('two copies of you that knock out up to 3 monsters', 'نسختان منك تهزمان حتى 3 وحوش')],
    orb: ['🌀', t('Spinning energy orb', 'كرة الطاقة الدوّارة'), t('spins around you and knocks out monsters before they reach you', 'تدور حولك وتهزم الوحوش قبل أن تصل إليك')],
    sage: ['✨', t('Golden aura', 'الهالة الذهبية'), t('a higher jump, fire does not burn you and you beat any monster you touch', 'قفزة أعلى، والنار لا تحرقك، وتهزم أي وحش تلمسه')],
  };
  const why = over && {
    fall: t('You fell!', 'سقطت!'),
    fire: t('You touched the fire!', 'لمست النار!'),
    enemy: t('A monster caught you!', 'أمسك بك أحد الوحوش!'),
    wrong: t('Wrong answer.', 'إجابة غير صحيحة.'),
    late: t('Time is up.', 'انتهى الوقت.'),
    error: t('The game stopped.', 'توقفت اللعبة.'),
    trialdone: t('Your free game is over!', 'انتهت محاولتك المجانية!'),
  }[over.why];
  const freeEnd = free;
  const promo = (
    <p className="qtip small">{t('With a course or a draw entry, you answer a question at each door, earn 🔥 streaks for every right answer, climb the ranking and enter the prize draw.', 'مع الكورس أو الاشتراك في السحب، بتجاوب على سؤال عند كل باب، وبتكسب 🔥 استريكات على كل إجابة صحيحة، وبتطلع في الترتيب، وبتدخل السحب على الجوايز.')}</p>
  );
  // a link out of the game (the draw, the courses) leaves the full screen first
  const toJoin = () => { if (full) closeFull(); };
  const joinBtn = <a className="btn" href={joinHref} onClick={toJoin}>🎟️ {t('Join the draw', 'اشترك في السحب')}</a>;
  const coursesLink = coursesHref ? <a className="small qcourses" href={coursesHref} onClick={toJoin}>{t('Browse courses ›', 'تصفّح الكورسات ›')}</a> : null;

  return (
    <div className={`quest${full ? ' qfull' : ''}`} dir="ltr" ref={rootRef}>
      <div className="qhud" ref={hudRef}>
        <span className="qlvl"><b>{t('Level', 'المستوى')} {level}</b>{info.title ? <> · <span dir="auto">{info.title}</span></> : null}</span>
        <span className="qtheme" title={t(th[1], th[2])}>{th[0]} <span className="qhide">{t(th[1], th[2])}</span></span>
        {freeEnd && <span className="qtrial">{t('Free game', 'محاولة مجانية')}{lives > 0 && ['play', 'door', 'paused'].includes(phase) ? <> · {'❤️'.repeat(Math.min(lives, 10))}</> : null}</span>}
        {freeEnd && ['play', 'door', 'paused'].includes(phase) && <button type="button" className="qleave" onClick={leave}>{t('Leave', 'خروج')}</button>}
        {practice && <span className="qtrial">{t('Practice', 'تجربة')}</span>}
        {!preview && !free && <span className="qscore" title={practice ? t('Practice score (not saved)', 'نتيجة التجربة (لا تُحفظ)') : t('Your score', 'نتيجتك')}>🎯 {score}</span>}
        {!preview && !free && !practice && <span title={t('Your best score', 'أعلى نتيجة لك')}>🏆 {bestScore}</span>}
        {freeEnd && <a className="qjoinhud" href={joinHref} onClick={toJoin}>🎟️ {t('Join the draw', 'اشترك في السحب')}</a>}
        {pw && phase === 'play' && POWERS[pw.kind] && (
          <span className={`qpw on ${pw.kind}`} title={POWERS[pw.kind][1]}>{POWERS[pw.kind][0]} <span className="qhide">{POWERS[pw.kind][1]}</span> <b>{pw.kind === 'clone' ? `${pw.left}s · ${3 - pw.used}×` : `${pw.left}s`}</b></span>
        )}
        {full && <button type="button" className="qexit" onClick={() => closeFull()} aria-label={t('Exit full screen', 'الخروج من الشاشة الكاملة')} title={t('Exit full screen', 'الخروج من الشاشة الكاملة')}>✕</button>}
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
              {practice && <li>{t('Practice for the admin team: the real levels, doors and questions. Nothing is saved: no score, streaks, ranking or draw.', 'تجربة للتيم الإداري: نفس المستويات والأبواب والأسئلة الحقيقية. لا يُحفظ شيء: لا نتيجة ولا استريكات ولا ترتيب ولا سحب.')}</li>}
              {freeEnd
                ? <li>{t('This is the free game: no questions and no level limit. At some doors you get a short message from the academy; the door opens after 30 seconds. The free game does not earn streaks or enter the draw.', 'دي اللعبة المجانية: من غير أسئلة ومن غير حد للمستويات. عند بعض الأبواب هتظهر لك رسالة قصيرة من الأكاديمية، والباب يفتح بعد 30 ثانية. اللعبة المجانية مفيهاش استريكات ولا دخول السحب.')}</li>
                : <li>{t('At each question door the game stops: answer before the time runs out. Your score comes from right answers, and fast answers get more.', 'عند كل باب أسئلة تتوقف اللعبة: أجب قبل انتهاء الوقت. نتيجتك من الإجابات الصحيحة، والإجابة الأسرع تأخذ نقاطًا أكثر.')}</li>}
              <li>{freeEnd
                ? t('You have a few lives: a fall, fire or a monster takes one and starts the same level again. The free game ends when the lives run out or you press Leave.', 'معك عدة أرواح: السقوط أو النار أو الوحوش تأخذ روحًا وتعيد نفس المستوى. تنتهي المحاولة المجانية عند نفاد الأرواح أو عند الضغط على «خروج».')
                : t('A fall, fire, a monster, or a wrong or late answer sends you back to the start of the same level, and you lose the points of that level.', 'السقوط أو النار أو الوحوش أو الإجابة الخاطئة أو المتأخرة تعيدك إلى بداية نفس المستوى، وتخسر نقاط هذا المستوى.')}</li>
              <li>{t('Land on top of a monster to knock it out, but not the horned beetle, and the rock giant needs two jumps. Ice slides, wooden planks break, clouds bounce.', 'اهبط فوق الوحش لتهزمه، ما عدا الخنفساء ذات القرون، والعملاق الصخري يحتاج قفزتين. الجليد ينزلق، والألواح الخشبية تنكسر، والسحب تقفز بك.')}</li>
            </ul>
            <div className="qpowers" dir="auto">
              {Object.entries(POWERS).map(([k, [ic, name, what]]) => <span key={k} className={`qpw ${k}`}><b>{ic} {name}</b> <span className="small">{what}</span></span>)}
            </div>
            <p className="small qkeys">{t('Keys: ← → to move, Space to jump, Shift to dash, ↓ to slide, J to punch. Phone: the buttons under the game. The punch beats every monster, even horned ones; the slide goes under bats and kicks small monsters.', 'الأزرار: ← → للحركة، المسافة للقفز، Shift للاندفاع، ↓ للانزلاق، J للكمة. على الهاتف: الأزرار أسفل اللعبة. اللكمة تهزم أي وحش حتى صاحب القرون، والانزلاق يمر تحت الخفافيش ويركل الوحوش الصغيرة.')}</p>
            {err && <p className="err">{err}</p>}
            <button type="button" className="btn" onClick={start} disabled={phase === 'loading'}>{phase === 'loading' ? t('Starting…', 'جارٍ البدء…') : preview || practice ? t('Try it', 'جرّب') : freeEnd ? t('Play for free', 'العب مجانًا') : from > 1 ? t(`Go on from level ${from}`, `أكمل من المستوى ${from}`) : t('Start from level 1', 'ابدأ من المستوى 1')}</button>
          </div>
        )}

        {phase === 'used' && (
          <div className="qover" dir="auto">
            <h3>{t('Your free games are used', 'استخدمت محاولاتك المجانية')}</h3>
            {promo}
            {joinBtn}
            {coursesLink}
            {err && <p className="small">{err}</p>}
          </div>
        )}

        {phase === 'left' && (
          <div className="qover" dir="auto">
            <h3>{t('Thanks for playing!', 'شكرًا على اللعب!')}</h3>
            <p>{t(`You reached level ${level}.`, `وصلت إلى المستوى ${level}.`)}</p>
            {promo}
            <div className="qacts">{joinBtn}<button type="button" className="btn ghost" onClick={() => { setPhase('intro'); setErr(''); }}>{t('Play again', 'العب مرة أخرى')}</button></div>
            {coursesLink}
          </div>
        )}

        {phase === 'paused' && (
          <div className="qover" dir="auto">
            <h3>{t('Paused', 'متوقفة مؤقتًا')}</h3>
            <button type="button" className="btn" onClick={() => { snd.unlock(); if (!full) openFull(); setPhase('play'); }}>{t('Continue', 'متابعة')}</button>
          </div>
        )}

        {phase === 'door' && door && (
          <div className="qover qdoor" dir="auto" role="dialog" aria-modal="true" aria-label={t('Question', 'سؤال')}>
            {door.loading && <p>{t('Opening the door…', 'جارٍ فتح الباب…')}</p>}
            {door.trial && (
              door.line ? (
                <div className={`qmsg ${door.line.kind}`}>
                  <span className="qmsg-tag">{door.line.kind === 'boudy'
                    ? <><img src="/boudy-avatar.png" alt="" /> {t('A word from BoUdy', 'كلمة من BoUdy')}</>
                    : door.line.kind === 'streak' ? <>🔥 {t('How to collect streaks', 'إزاي تجمع الاستريكات')}</>
                      : <>🎓 {t('BoUdy Academy', 'أكاديمية BoUdy')}</>}</span>
                  <p className="qmsg-text">{door.line.kind === 'boudy' ? <>«{door.line.text}»</> : door.line.text}</p>
                  <div className="qmsg-wait" aria-live="polite">
                    <span className="qmsg-bar"><span style={{ width: `${((WAIT - wait) / WAIT) * 100}%` }} /></span>
                    {wait > 0 && <span className="small">{t(`The door opens in ${wait} seconds`, `الباب يفتح بعد ${wait} ثانية`)}</span>}
                  </div>
                  <button type="button" className="btn" onClick={goOn} disabled={wait > 0}>{wait > 0 ? `${wait}` : t('Continue playing', 'كمّل اللعب')}</button>
                  <a className="small qmsg-join" href={joinHref} onClick={toJoin}>{t('Want questions, streaks and the prize draw? Join the draw ›', 'عايز تلعب بالأسئلة وتجمع استريكات وتدخل السحب؟ اشترك في السحب ›')}</a>
                </div>
              ) : (
                <>
                  <h3>🚪 {t('Question door', 'باب الأسئلة')}</h3>
                  <p className="small">{t('Here, course students answer a question from their course against the clock. Every right answer raises their score and earns 🔥 streaks, a place in the ranking and the prize draw.', 'هنا طلاب الكورسات بيجاوبوا على سؤال من كورسهم قبل ما الوقت يخلص. كل إجابة صحيحة بتزوّد نتيجتهم وبتديهم 🔥 استريكات ومكان في الترتيب والسحب على الجوايز.')}</p>
                  <button type="button" className="btn" onClick={goOn} autoFocus>{t('Continue playing', 'كمّل اللعب')}</button>
                </>
              )
            )}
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
                    {door.result.pts > 0 && <p className="qpts">+{door.result.pts} {t('to your score', 'لنتيجتك')}{door.result.fun > 0 ? <small> · {t(`+${door.result.fun} 🔥 streaks`, `+${door.result.fun} 🔥 استريك`)}</small> : null}</p>}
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
            {!preview && !free && <p className="qpts">{practice ? t(`Practice score: ${score}`, `نتيجة التجربة: ${score}`) : t(`Score so far: ${score}`, `نتيجتك حتى الآن: ${score}`)}</p>}
            {free && (
              <a className="qcallout" href={joinHref} onClick={toJoin}>
                <span className="qarrow" aria-hidden="true">➜</span>
                <span>{t('Want to join the draw for the biggest prizes? Press here', 'عايز تنضم معانا للسحب على أكبر الجوائز؟ اضغط هنا')}</span>
              </a>
            )}
            {done && <button type="button" className={free ? 'btn ghost' : 'btn'} onClick={() => next(done.n + 1)}>{t('Next level', 'المستوى التالي')}</button>}
            {free && coursesLink}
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
            {freeEnd && over.life ? (
              <>
                <p>{t(`Lives left: ${over.lives}`, `الأرواح المتبقية: ${over.lives}`)} {'❤️'.repeat(Math.min(over.lives, 10))}</p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                  <button type="button" className="btn" onClick={resume}>{t(`Play level ${over.n} again`, `أعد المستوى ${over.n}`)}</button>
                  <button type="button" className="btn ghost" onClick={leave}>{t('Leave', 'خروج')}</button>
                </div>
              </>
            ) : freeEnd ? (
              <>
                <p>{t(`You reached level ${over.n}. This free game is over.`, `وصلت إلى المستوى ${over.n}. انتهت هذه اللعبة المجانية.`)}</p>
                {promo}
                <div className="qacts">{joinBtn}<button type="button" className="btn ghost" onClick={() => { setOver(null); setPhase('intro'); }}>{t('Play again', 'العب مرة أخرى')}</button></div>
                {coursesLink}
              </>
            ) : (
              <>
                {!preview && <p className="qpts">{practice ? t(`Practice score: ${score}`, `نتيجة التجربة: ${score}`) : t(`Your score: ${score}`, `نتيجتك: ${score}`)}</p>}
                <p>{t(`You were on level ${over.n}.`, `كنت في المستوى ${over.n}.`)}{!preview && !practice && <> {t(`Your best score: ${bestScore} (best level ${best}).`, `أعلى نتيجة لك: ${bestScore} (أعلى مستوى ${best}).`)}</>}{won > 0 && <> {t(`🔥 Streaks this run: ${won}.`, `🔥 استريكات هذه المحاولة: ${won}.`)}</>}</p>
                <button type="button" className="btn" onClick={start}>{preview ? t('Try again', 'جرّب مرة أخرى') : t(`Try level ${from} again`, `أعد المستوى ${from}`)}</button>
              </>
            )}
          </div>
        )}
      </div>
      <div className="qpad" ref={padRef} aria-label={t('Game buttons', 'أزرار اللعبة')}>
        <div>{pad('left', t('Move left', 'تحرك لليسار'), '◀')}{pad('right', t('Move right', 'تحرك لليمين'), '▶')}</div>
        <div>
          {pad('hit', t('Punch', 'لكمة'), '👊')}
          {pad('slide', t('Slide', 'انزلاق'), '⤵')}
          {pad('dash', t('Dash', 'اندفاع'), '⚡')}
          {pad('jump', t('Jump', 'اقفز'), '⤒')}
        </div>
      </div>
    </div>
  );
}
