'use client';
import { useEffect } from 'react';

// While a team page is open and on screen, tell the server once a minute (counts "time active")
export default function Heartbeat() {
  useEffect(() => {
    const ping = () => { if (document.visibilityState === 'visible') fetch('/api/heartbeat', { method: 'POST', keepalive: true }).catch(() => {}); };
    ping();
    const t = setInterval(ping, 60000);
    return () => clearInterval(t);
  }, []);
  return null;
}
