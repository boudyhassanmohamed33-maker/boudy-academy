'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useT } from '@/components/LangCtx';
import { academyTone, notify, alertState, savePush } from '@/lib/alertClient';

// On every student page: a big round chat button with the number of unread messages
// (team replies + messages from BoUdy Academy). Checks every 25 seconds; something new plays the academy tone
// and, if notifications are allowed, shows one. Hidden (but still listening) on pages where it would get in the way.
const HIDE = ['/ask', '/read', '/watch', '/exams/'];

export default function StudentChatFab() {
  const t = useT();
  const path = usePathname() || '';
  const router = useRouter();
  const [u, setU] = useState({ academy: 0, replies: 0 });
  const last = useRef(null);
  const tr = useRef(t);
  useEffect(() => { tr.current = t; });
  useEffect(() => {
    if (alertState() === 'granted') savePush();
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch('/api/student-alerts', { cache: 'no-store' });
        const d = await r.json();
        if (stop) return;
        const prev = last.current;
        const total = (d.academy || 0) + (d.replies || 0);
        if (prev && d.newest && d.newest !== prev.newest && total > (prev.academy || 0) + (prev.replies || 0)) {
          academyTone();
          if (document.visibilityState !== 'visible') {
            const tt = tr.current;
            notify('BoUdy Academy', d.academy > (prev.academy || 0) ? tt('New message from the academy', 'رسالة جديدة من الأكاديمية') : tt('New reply to your question', 'رد جديد على سؤالك'),
              d.academy > (prev.academy || 0) ? '/ask/academy' : '/ask');
          }
          if (window.location.pathname.startsWith('/ask')) router.refresh();
        }
        last.current = d;
        setU({ academy: d.academy || 0, replies: d.replies || 0 });
      } catch {}
    };
    check();
    const id = setInterval(check, 25000);
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { stop = true; clearInterval(id); document.removeEventListener('visibilitychange', onShow); };
  }, [router]);
  const n = u.academy + u.replies;
  if (HIDE.some((p) => path === p || path.startsWith(p.endsWith('/') ? p : p + '/'))) return null;
  return (
    <Link href={u.academy && !u.replies ? '/ask/academy' : '/ask'} className={`chatfab ${n ? 'has' : ''}`}
      aria-label={n ? t(`Messages, ${n} new`, `الرسائل، ${n} جديدة`) : t('Messages', 'الرسائل')}>
      <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.9 2 11.7c0 2.5 1.2 4.8 3.2 6.4L4.5 22l4.2-2.2c1 .3 2.1.4 3.3.4 5.5 0 10-3.9 10-8.6S17.5 3 12 3Z" /></svg>
      <span className="lbl">{t('Messages', 'الرسائل')}</span>
      {n > 0 && <b className="badge">{n > 99 ? '99+' : n}</b>}
    </Link>
  );
}
