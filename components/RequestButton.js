'use client';
import { useState, useTransition } from 'react';
import { requestAccess } from '@/app/actions/access';
import { useT } from '@/components/LangCtx';

const COLORS = ['#fc7300', '#ffb703', '#2a9d8f', '#4361ee', '#e63946', '#8338ec'];
// a small burst of paper pieces around the button (pure CSS; skipped when the phone asks for less motion)
export function Confetti() {
  const bits = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
    const d = 60 + ((i * 37) % 70);
    return { x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d - 30), r: (i * 47) % 360, c: COLORS[i % COLORS.length], w: 6 + (i % 3) * 2, delay: (i % 5) * 30 };
  });
  return (
    <span className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ '--x': `${b.x}px`, '--y': `${b.y}px`, '--r': `${b.r}deg`, background: b.c, width: b.w, height: b.w * 0.5, animationDelay: `${b.delay}ms` }} />
      ))}
    </span>
  );
}

// "Request access" on a locked course, lecture or review. One tap sends the request to the academy and
// the course's teacher, then shows "Request sent" with a little celebration.
export default function RequestButton({ subjectId, lessonId = null, reviewId = null, done = false, big = false, label }) {
  const t = useT();
  const [state, setState] = useState(done ? 'sent' : 'idle');
  const [party, setParty] = useState(false);
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const go = () => start(async () => {
    setErr('');
    const r = await requestAccess(subjectId, lessonId, reviewId).catch(() => ({ error: 'net' }));
    if (r?.ok) { setState('sent'); setParty(true); setTimeout(() => setParty(false), 1600); }
    else setErr(r?.error === 'too many' ? t('Too many requests today. Please try again tomorrow.', 'طلبات كثيرة اليوم. حاول مرة أخرى غدًا.')
      : t('The request could not be sent. Please try again.', 'تعذر إرسال الطلب. حاول مرة أخرى.'));
  });
  if (state === 'sent') {
    return (
      <span className={`reqbtn sent ${big ? 'big' : ''}`} role="status">
        {party && <Confetti />}
        <span className="reqok">{party ? '🎉 ' : '✓ '}{t('Request sent', 'تم إرسال الطلب')}</span>
        {big && <span className="small mut" style={{ display: 'block', marginTop: 4 }}>{t('The academy team will contact you soon.', 'فريق الأكاديمية هيتواصل معاك قريبًا.')}</span>}
      </span>
    );
  }
  return (
    <span className={`reqbtn ${big ? 'big' : ''}`}>
      <button type="button" className={`btn ${big ? '' : 'sm'} req`} onClick={go} disabled={pending}>
        {pending ? t('Sending…', 'جارٍ الإرسال…') : label || t('Request access', 'اطلب الفتح')}
      </button>
      {err && <span className="err small" role="alert" style={{ display: 'block' }}>{err}</span>}
    </span>
  );
}
