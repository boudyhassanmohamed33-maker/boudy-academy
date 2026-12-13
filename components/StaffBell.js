'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/components/LangCtx';
import { beep, notify, alertState, enablePush, savePush } from '@/lib/alertClient';

// A bell on every team page. It checks every 20 seconds for students waiting for a reply.
// New question: a short sound and, if allowed, a phone/computer notification.
// No reply after the set minutes: a second, different alert ("still unanswered").
// Works while a team page is open in a tab, even in the background (browsers then check about once a minute).
// Alerts with the site fully closed would need web push (keys and a sender), not set up yet.
export default function StaffBell() {
  const tr = useT();
  const [s, setS] = useState({ waiting: 0, late: 0 });
  const [perm, setPerm] = useState('granted');
  const last = useRef(null);
  useEffect(() => {
    const a = alertState();
    setPerm(a);
    if (a === 'granted') savePush();
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch('/api/staff-alerts', { cache: 'no-store' });
        const d = await r.json();
        if (stop) return;
        const prev = last.current;
        if (prev) {
          if (d.newest && d.newest !== prev.newest && d.waiting >= prev.waiting) { beep(1); notify(tr('New student question', 'سؤال جديد من طالب'), tr(`${d.waiting} waiting for a reply`, `${d.waiting} بانتظار الرد`)); }
          if (d.late > prev.late) { beep(3); notify(tr('Still unanswered', 'لم يتم الرد بعد'), tr(`${d.late} ${d.late === 1 ? 'student has' : 'students have'} waited too long`, `${d.late} طالب ينتظر منذ وقت طويل`)); }
        }
        last.current = d;
        setS(d);
        document.title = (d.waiting ? `(${d.waiting}) ` : '') + document.title.replace(/^\(\d+\) /, '');
      } catch {}
    };
    check();
    const t = setInterval(check, 20000);
    return () => { stop = true; clearInterval(t); };
  }, []);
  return (
    <div className={`bell ${s.late ? 'late' : s.waiting ? 'on' : ''}`}>
      <Link href="/staff/chats?tab=waiting" aria-label={tr(`${s.waiting} students waiting for a reply`, `${s.waiting} طالب بانتظار الرد`)}>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" /></svg>
        {s.waiting > 0 && <b>{s.waiting}</b>}
      </Link>
      {s.late > 0 && <span className="small">{s.late} {tr('still unanswered', 'بلا رد حتى الآن')}</span>}
      {perm === 'default' && (
        <button type="button" className="btn sm ghost" onClick={async () => setPerm(await enablePush())}>{tr('Turn on alerts', 'تفعيل التنبيهات')}</button>
      )}
    </div>
  );
}
