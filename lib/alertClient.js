'use client';
// Sound and phone/computer notifications for the team (works while a site tab is open, even in the background).

export function beep(times = 1) {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = new C();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = times > 1 ? 660 : 880;
      o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.3;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.start(t); o.stop(t + 0.26);
    }
  } catch {}
}

export const alertState = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

// Android Chrome only shows notifications through the site's service worker, so use it when there is one
export async function notify(title, body, url = '/staff/chats?tab=waiting') {
  try {
    if (alertState() !== 'granted') return;
    try { navigator.vibrate?.([180, 80, 180]); } catch {}
    const opts = { body, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'boudy-chat', renotify: true, data: { url } };
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg?.showNotification) { await reg.showNotification(title, opts); return; }
    const n = new Notification(title, opts);
    n.onclick = () => { window.focus(); location.href = url; };
  } catch {}
}

export async function askAlerts() {
  try { return await Notification.requestPermission(); } catch { return alertState(); }
}

// the academy's own short tone (students); falls back to a beep if the browser blocks it
export function academyTone() {
  try {
    const a = new Audio('/sounds/academy.wav');
    a.volume = 0.8;
    const p = a.play();
    if (p && p.catch) p.catch(() => beep(1));
  } catch { beep(1); }
}

// ===== notifications with the site closed (web push). Off when the key is not set in Vercel.
const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
export const pushOn = () => !!KEY;
export const isIos = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);
export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';

const toKey = (b64) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

async function swReady() {
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register('/sw.js');
  return await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(reg), 4000))]);
}

// subscribe this browser and tell the server; returns true when it worked
export async function savePush() {
  try {
    if (!pushOn() || !pushSupported() || Notification.permission !== 'granted') return false;
    const reg = await swReady();
    if (!reg?.pushManager) return false;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(KEY) });
    const r = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
    return r.ok;
  } catch { return false; }
}

// the "Allow notifications" button: asks the browser, then subscribes
export async function enablePush() {
  const p = await askAlerts();
  if (p === 'granted') await savePush();
  return p;
}
