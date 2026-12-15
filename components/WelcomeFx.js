'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';

// Right after a student signs in: falling confetti, a short soft tone and "welcome back" for a few seconds.
// It plays once (the sign-in leaves a 2-minute cookie that this removes). Nothing to press; it does not block the page.
const BITS = Array.from({ length: 36 }, (_, i) => {
  const r = (n) => ((Math.sin(i * 71.3 + n * 17.9) + 1) / 2);
  return {
    left: `${Math.round(r(1) * 100)}%`, delay: `${(r(2) * 0.9).toFixed(2)}s`, dur: `${(2.2 + r(3) * 1.6).toFixed(2)}s`,
    size: 6 + Math.round(r(4) * 6), color: ['#fc7300', '#2aa8e0', '#16a34a', '#facc15', '#ec4899', '#8b5cf6'][i % 6],
    round: i % 3 === 0, rot: Math.round(r(5) * 360),
  };
});

function chime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // allowed after the sign-in tap; otherwise it stays quiet
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      const at = ctx.currentTime + i * 0.11;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.12, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
      o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.4);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {}
}

export default function WelcomeFx({ name }) {
  const t = useT();
  const [on, setOn] = useState(true);
  useEffect(() => {
    document.cookie = 'ba-hi=; Max-Age=0; path=/';
    chime();
    const id = setTimeout(() => setOn(false), 3600);
    return () => clearTimeout(id);
  }, []);
  if (!on) return null;
  return (
    <div className="hifx" aria-hidden="true">
      <div className="confetti">
        {BITS.map((b, i) => <i key={i} style={{ left: b.left, animationDelay: b.delay, animationDuration: b.dur, width: b.size, height: b.round ? b.size : b.size * 0.45, background: b.color, borderRadius: b.round ? '50%' : 2, '--r': `${b.rot}deg` }} />)}
      </div>
      <div className="hitoast" role="status">👋 {name ? t(`Welcome back, ${name}!`, `أهلًا بعودتك يا ${name}!`) : t('Welcome back!', 'أهلًا بعودتك!')}</div>
    </div>
  );
}
