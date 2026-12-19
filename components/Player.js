'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/components/LangCtx';

// Video player with a moving watermark (the student's code only).
// YouTube: our own controls on top of the YouTube player (controls=0), with a layer that takes
// every click, so the title, the "Watch on YouTube" link and the logo can't be pressed.
// Google Drive / other: the provider's frame with a guard over its top bar.
// lessonId: counts "opened" once per visit and "played" the first time the video starts.

let apiPromise = null;
function loadYT() {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { try { prev?.(); } catch {} resolve(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => { apiPromise = null; reject(new Error('YouTube did not load')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

const fmt = (s) => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(x).padStart(2, '0')}`;
};
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function useViews(lessonId, onBlocked) {
  const played = useRef(false);
  const done = useRef(false);
  const send = useCallback(async (kind) => {
    if (!lessonId) return null;
    try {
      const r = await fetch('/api/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lesson: lessonId, kind }), keepalive: true });
      return r.status === 200 ? await r.json() : null;
    } catch { return null; }
  }, [lessonId]);
  useEffect(() => { played.current = false; done.current = false; send('open'); }, [send]);
  // the first start of this visit counts one view; no views left = the video stops and the page offers a request
  const play = useCallback(() => {
    if (played.current) return;
    played.current = true;
    send('play').then((j) => { if (j?.blocked) onBlocked?.(); });
  }, [send, onBlocked]);
  // watched to the end: the lesson counts as done (the deadline is met and the admin is told)
  const finish = useCallback(() => { if (!done.current) { done.current = true; send('done'); } }, [send]);
  return { play, finish };
}

function NoViews() {
  const t = useT();
  return (
    <div className="ytcover noviews" role="alert">
      <span className="ytmsg">{t('You have used all the views of this video. Refresh the page to ask the academy for more.', 'استخدمت كل مرات المشاهدة لهذا الفيديو. حدّث الصفحة لطلب مشاهدات إضافية من الأكاديمية.')}
        <br /><button type="button" className="btn sm" style={{ marginTop: 10 }} onClick={() => window.location.reload()}>{t('Refresh', 'تحديث الصفحة')}</button></span>
    </div>
  );
}

// stops: activities that pause the video at their time (YouTube only); renderStop draws one of them
export default function Player({ src, yt, start = 0, title, mark, lessonId, stops, renderStop }) {
  if (yt) return <YouTubePlayer id={yt} start={start} title={title} mark={mark} lessonId={lessonId} stops={stops} renderStop={renderStop} />;
  return <FramePlayer src={src} title={title} mark={mark} lessonId={lessonId} />;
}

// Google Drive and other players: the frame loads only after "Start", so the start counts one view;
// the provider does not tell the page when the video ends, so the student presses "I finished watching".
function FramePlayer({ src, title, mark, lessonId }) {
  const t = useT();
  const [blocked, setBlocked] = useState(false);
  const [on, setOn] = useState(!lessonId);
  const [fin, setFin] = useState(false);
  const { play, finish } = useViews(lessonId, () => setBlocked(true));
  return (
    <>
      <div className="player">
        {on && !blocked && <iframe src={src} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />}
        <div className="guard" aria-hidden="true" />
        {mark ? <div className="wm" aria-hidden="true">{mark}</div> : null}
        {!on && !blocked && (
          <button type="button" className="ytcover" onClick={() => { setOn(true); play(); }} aria-label={t('Play', 'تشغيل')}>
            <span className="ytbig" aria-hidden="true">▶</span>
          </button>
        )}
        {blocked && <NoViews />}
      </div>
      {lessonId && on && !blocked && (
        <div style={{ marginTop: 8, display: 'flex', justifyContent: 'flex-end' }}>
          {fin ? <span className="okmsg small">{t('Marked as watched. Well done!', 'تم تسجيل المشاهدة. أحسنت!')}</span>
            : <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => { finish(); setFin(true); }}>✓ {t('I finished watching', 'أنهيت المشاهدة')}</button>}
        </div>
      )}
    </>
  );
}

function YouTubePlayer({ id, start, title, mark, lessonId, stops, renderStop }) {
  const t = useT();
  const box = useRef(null);
  const host = useRef(null);
  const yp = useRef(null);
  const [blocked, setBlocked] = useState(false);
  const { play: onPlay, finish } = useViews(lessonId, useCallback(() => { setBlocked(true); try { yp.current?.pauseVideo(); } catch {} }, []));
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState(-1); // -1 not started, 0 ended, 1 playing, 2 paused, 3 buffering
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(start || 0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(100);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [full, setFull] = useState(false);
  const [showCtl, setShowCtl] = useState(true);
  const hideTimer = useRef(null);
  const [stop, setStop] = useState(null);
  const shownStops = useRef(new Set());
  const lastTime = useRef(start || 0);

  useEffect(() => {
    let dead = false;
    const el = document.createElement('div');
    host.current?.appendChild(el);
    loadYT().then((YT) => {
      if (dead) return;
      yp.current = new YT.Player(el, {
        host: 'https://www.youtube-nocookie.com',
        videoId: id,
        width: '100%', height: '100%',
        playerVars: {
          controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, playsinline: 1, disablekb: 1,
          fs: 0, cc_load_policy: 0, start: start || 0, origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            if (dead) return;
            setReady(true);
            setDur(e.target.getDuration() || 0);
            setVol(e.target.getVolume() ?? 100);
            setMuted(!!e.target.isMuted());
            const f = e.target.getIframe?.();
            if (f) { f.setAttribute('title', title || 'Video'); f.setAttribute('tabindex', '-1'); }
          },
          onStateChange: (e) => {
            if (dead) return;
            setState(e.data);
            if (e.data === 1) { setStarted(true); onPlay(); setDur(e.target.getDuration() || 0); }
            if (e.data === 0) finish();
          },
          onPlaybackRateChange: (e) => { if (!dead) setRate(e.data); },
          onError: () => { if (!dead) setFailed(true); },
        },
      });
    }).catch(() => { if (!dead) setFailed(true); });
    return () => {
      dead = true;
      try { yp.current?.destroy(); } catch {}
      yp.current = null;
      el.remove();
    };
    // the player is built once per video; title changes don't need a new one
  }, [id, start]);

  // keep the time line moving
  useEffect(() => {
    if (!ready) return;
    const iv = setInterval(() => {
      const p = yp.current;
      if (!p?.getCurrentTime) return;
      const now = p.getCurrentTime() || 0;
      setTime(now);
      // an activity inside the video: pause at its time while playing on (not after a jump past it)
      if (stops?.length && renderStop && p.getPlayerState?.() === 1) {
        const hit = stops.find((x) => !shownStops.current.has(x.id) && x.at_sec > lastTime.current - 0.5 && x.at_sec <= now && now - x.at_sec < 2);
        if (hit) { shownStops.current.add(hit.id); p.pauseVideo(); setStop(hit); }
      }
      lastTime.current = now;
      const d = p.getDuration?.();
      if (d) setDur(d);
    }, 400);
    return () => clearInterval(iv);
  }, [ready, stops, renderStop]);

  // fullscreen state (real fullscreen, or the page-filling fallback on iPhone)
  useEffect(() => {
    const on = () => setFull(document.fullscreenElement === box.current || document.webkitFullscreenElement === box.current);
    document.addEventListener('fullscreenchange', on);
    document.addEventListener('webkitfullscreenchange', on);
    return () => { document.removeEventListener('fullscreenchange', on); document.removeEventListener('webkitfullscreenchange', on); };
  }, []);

  const playing = state === 1 || state === 3;
  const toggle = () => {
    const p = yp.current; if (!p || !ready) return;
    if (playing) p.pauseVideo(); else { if (state === 0) p.seekTo(0, true); p.playVideo(); }
  };
  const seek = (s) => { const p = yp.current; if (!p || !ready) return; const v = Math.min(Math.max(0, s), dur || s); p.seekTo(v, true); setTime(v); };
  const setVolume = (v) => { const p = yp.current; if (!p) return; p.setVolume(v); if (v > 0 && p.isMuted()) { p.unMute(); setMuted(false); } setVol(v); };
  const toggleMute = () => { const p = yp.current; if (!p) return; if (p.isMuted()) { p.unMute(); setMuted(false); } else { p.mute(); setMuted(true); } };
  const setSpeed = (r) => { const p = yp.current; if (!p) return; p.setPlaybackRate(r); setRate(r); };
  const toggleFull = () => {
    const el = box.current; if (!el) return;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document); return; }
    if (full) { setFull(false); return; } // page-filling fallback
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req) {
      try {
        const r = req.call(el);
        if (r && typeof r.catch === 'function') r.catch(() => setFull(true));
        return;
      } catch {}
    }
    setFull(true);
  };
  // Escape closes the page-filling fallback
  useEffect(() => {
    if (!full) return;
    const k = (e) => { if (e.key === 'Escape' && !(document.fullscreenElement || document.webkitFullscreenElement)) setFull(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [full]);

  const wake = () => {
    setShowCtl(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setShowCtl(false), 2600);
  };
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const onKey = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === ' ' || e.key === 'k') { e.preventDefault(); toggle(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); seek(time + 10); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); seek(time - 10); }
    else if (e.key === 'f') { e.preventDefault(); toggleFull(); }
    else if (e.key === 'm') { e.preventDefault(); toggleMute(); }
    wake();
  };

  const ctlVisible = !playing || showCtl;
  const pct = dur ? Math.min(100, (time / dur) * 100) : 0;
  const cls = ['player', 'yt', full ? 'full' : '', ctlVisible ? 'ctlon' : '', playing ? 'isplaying' : ''].filter(Boolean).join(' ');

  return (
    <div className={cls} ref={box} tabIndex={0} onKeyDown={onKey} onMouseMove={wake} onTouchStart={wake} aria-label={title}>
      <div className="ythost" ref={host} />
      {/* every click lands here, never on YouTube */}
      <div className="ytshield" onClick={() => { toggle(); wake(); }} onDoubleClick={toggleFull} aria-hidden="true" />
      {/* covers YouTube's own title, logo and suggestions before the start, while paused and at the end */}
      {(!started || state === 0) && (
        <button type="button" className="ytcover" onClick={toggle} disabled={!ready && !failed} aria-label={t('Play', 'تشغيل')}>
          {failed
            ? <span className="ytmsg">{t('This video could not load. Refresh the page or try again later.', 'تعذّر تحميل الفيديو. حدّث الصفحة أو حاول لاحقاً.')}</span>
            : <span className="ytbig" aria-hidden="true">{state === 0 ? '↻' : ready ? '▶' : '…'}</span>}
        </button>
      )}
      {started && state === 2 && <div className="yttopband" aria-hidden="true" />}
      {blocked && <NoViews />}
      {mark ? <div className="wm" aria-hidden="true">{mark}</div> : null}
      {stop && (
        <div className="funstop" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <div className="funstopin">
            {renderStop(stop, {
              done: () => { setStop(null); yp.current?.playVideo(); },
              // round 32: back to the start of this part (the previous stop, or the beginning) to watch it again
              rewind: () => {
                const back = Math.max(0, ...(stops || []).filter((x) => x.at_sec < stop.at_sec).map((x) => x.at_sec));
                shownStops.current.delete(stop.id);
                lastTime.current = back;
                setStop(null);
                try { yp.current?.seekTo(back, true); yp.current?.playVideo(); } catch {}
              },
            })}
          </div>
        </div>
      )}
      <div className="ytctl" dir="ltr" onClick={(e) => e.stopPropagation()}>
        {stops?.length > 0 && dur > 0 && <div className="ytmarks" aria-hidden="true">{stops.map((x) => <i key={x.id} style={{ left: `${Math.min(100, (x.at_sec / dur) * 100)}%` }} />)}</div>}
        <input className="ytseek" type="range" min={0} max={Math.max(1, Math.floor(dur))} step={1} value={Math.floor(time)}
          onChange={(e) => seek(Number(e.target.value))} aria-label={t('Seek', 'التقديم')} disabled={!ready}
          style={{ '--p': `${pct}%` }} />
        <div className="ytrow">
          <button type="button" onClick={toggle} disabled={!ready} aria-label={playing ? t('Pause', 'إيقاف مؤقت') : t('Play', 'تشغيل')}>{playing ? '❚❚' : '▶'}</button>
          <button type="button" onClick={() => seek(time - 10)} disabled={!ready} aria-label={t('Back 10 seconds', 'رجوع 10 ثوانٍ')}>−10</button>
          <button type="button" onClick={() => seek(time + 10)} disabled={!ready} aria-label={t('Forward 10 seconds', 'تقديم 10 ثوانٍ')}>+10</button>
          <span className="yttime">{fmt(time)} / {fmt(dur)}</span>
          <span className="ytgrow" />
          <button type="button" onClick={toggleMute} disabled={!ready} aria-label={muted ? t('Unmute', 'تشغيل الصوت') : t('Mute', 'كتم الصوت')}>{muted || vol === 0 ? '🔇' : '🔊'}</button>
          <input className="ytvol" type="range" min={0} max={100} step={5} value={muted ? 0 : vol}
            onChange={(e) => setVolume(Number(e.target.value))} aria-label={t('Volume', 'مستوى الصوت')} disabled={!ready} />
          <select value={rate} onChange={(e) => setSpeed(Number(e.target.value))} aria-label={t('Speed', 'السرعة')} disabled={!ready}>
            {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
          </select>
          <button type="button" onClick={toggleFull} aria-label={full ? t('Exit full screen', 'الخروج من ملء الشاشة') : t('Full screen', 'ملء الشاشة')}>{full ? '⤡' : '⤢'}</button>
        </div>
      </div>
    </div>
  );
}
