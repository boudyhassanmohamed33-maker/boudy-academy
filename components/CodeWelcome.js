'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { codeSeen } from '@/app/actions/student';

// Shown once, right after a new student's first sign-in: a small celebration with their student code.
// Closing it marks it as seen, so it never comes back (only the academy sees the code after that).
const SHOT = [['en', 'ltr', 'Take a screenshot of this code and keep it'], ['ar', 'rtl', 'التقط لقطة شاشة لهذا الكود واحتفظ بها']];

export default function CodeWelcome({ code, name, lang = 'en' }) {
  const ar = lang === 'ar';
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const btn = useRef(null);
  // light confetti: fixed pieces so the server and the browser draw the same thing
  const bits = useMemo(() => Array.from({ length: 42 }, (_, i) => {
    const r = (n) => ((Math.sin(i * 97.13 + n * 13.7) + 1) / 2);
    return {
      left: `${Math.round(r(1) * 100)}%`, delay: `${(r(2) * 2.4).toFixed(2)}s`, dur: `${(3.2 + r(3) * 2.6).toFixed(2)}s`,
      size: 6 + Math.round(r(4) * 6), color: ['#fc7300', '#2aa8e0', '#16a34a', '#facc15', '#ec4899', '#8b5cf6'][i % 6],
      round: i % 3 === 0, rot: Math.round(r(5) * 360),
    };
  }), []);
  useEffect(() => { btn.current?.focus(); }, []);
  if (!open || !code) return null;
  const close = async () => {
    if (busy) return;
    setBusy(true);
    try { await codeSeen(); } catch {}
    setOpen(false);
  };
  const first = String(name || '').trim().split(/\s+/)[0];
  return (
    <div className="cwbg" role="dialog" aria-modal="true" aria-labelledby="cw-title" onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <div className="confetti" aria-hidden="true">
        {bits.map((b, i) => <i key={i} style={{ left: b.left, animationDelay: b.delay, animationDuration: b.dur, width: b.size, height: b.round ? b.size : b.size * 0.45, background: b.color, borderRadius: b.round ? '50%' : 2, '--r': `${b.rot}deg` }} />)}
      </div>
      <div className="cwcard">
        <div className="cwcheck" aria-hidden="true">
          <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
        </div>
        <h2 id="cw-title">{ar ? `أهلًا بك في BoUdy Academy${first ? `، ${first}` : ''}!` : `Welcome to BoUdy Academy${first ? `, ${first}` : ''}!`}</h2>
        <p className="cwshot">
          {(ar ? SHOT.slice().reverse() : SHOT).map(([l, d, txt]) => <span key={l} lang={l} dir={d}>{txt}</span>)}
        </p>
        <div className="cwcode" dir="ltr" aria-label={ar ? 'كود الطالب' : 'Student code'}>
          {code.split('').map((c, i) => <span key={i} style={{ animationDelay: `${0.5 + i * 0.08}s` }}>{c}</span>)}
        </div>
        <p className="small mut">{ar ? 'هذا كود الطالب الخاص بك. ستحتاجه عند التواصل مع الأكاديمية، ولن يظهر لك مرة أخرى.' : 'This is your student code. You will need it when you contact the academy, and it will not be shown again.'}</p>
        <button ref={btn} type="button" className="btn big" onClick={close} disabled={busy} style={{ width: '100%' }}>
          {ar ? 'حفظت الكود، ابدأ' : 'I saved my code, let’s start'}
        </button>
      </div>
    </div>
  );
}
