'use client';
import { useEffect, useRef } from 'react';

// Video frame + moving watermark with the student's phone + a click guard over the
// top bar, so the "open on YouTube / Drive" and share buttons can't be pressed.
// lessonId: counts "opened" once per visit and, for YouTube, "played" the first time the video starts.
export default function Player({ src, title, mark, lessonId }) {
  const frame = useRef(null);
  useEffect(() => {
    if (!lessonId) return;
    const send = (kind) => fetch('/api/view', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lesson: lessonId, kind }), keepalive: true }).catch(() => {});
    send('open');
    if (!/youtube(-nocookie)?\.com/.test(src)) return;
    let played = false;
    const onMsg = (e) => {
      if (!/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin) || e.source !== frame.current?.contentWindow) return;
      let d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      const state = d?.event === 'onStateChange' ? d.info : d?.event === 'infoDelivery' ? d.info?.playerState : undefined;
      if (state === 1 && !played) { played = true; send('play'); }
    };
    window.addEventListener('message', onMsg);
    // ask the player to send its events here
    const hello = () => { try { frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*'); } catch {} };
    const f = frame.current;
    f?.addEventListener('load', hello);
    const t = setInterval(() => { if (!played) hello(); }, 3000);
    return () => { window.removeEventListener('message', onMsg); f?.removeEventListener('load', hello); clearInterval(t); };
  }, [lessonId, src]);
  return (
    <div className="player">
      <iframe ref={frame} src={src} title={title} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      <div className="guard" aria-hidden="true" />
      <div className="wm" aria-hidden="true">{mark}</div>
    </div>
  );
}
