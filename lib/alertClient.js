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
// The key is read from the server at run time (so a key changed in Vercel never leaves phones on an old one);
// the one built into the page is only a fallback.
const BUILT_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '';
let serverKey = null;
async function getKey() {
  if (serverKey !== null) return serverKey;
  try {
    const r = await fetch('/api/push', { cache: 'no-store' });
    const d = r.ok ? await r.json() : null;
    serverKey = (d && typeof d.key === 'string' && d.key) || BUILT_KEY;
  } catch { serverKey = BUILT_KEY; }
  return serverKey;
}
export const pushOn = () => !!BUILT_KEY;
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
const sameKey = (buf, b64) => {
  try {
    if (!buf) return true; // the browser does not say: keep it
    const a = new Uint8Array(buf), b = toKey(b64);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  } catch { return true; }
};

async function swReady() {
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  const ready = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))]);
  return ready || reg;
}

// Subscribe this browser and tell the server. Runs on every visit, so a phone that lost its subscription
// (reinstalled, cleared, key changed) is saved again by itself. Returns 'saved' | 'no-permission' | 'unsupported' | 'error'.
export async function savePush() {
  try {
    if (!pushSupported()) return 'unsupported';
    if (Notification.permission !== 'granted') return 'no-permission';
    const key = await getKey();
    if (!key) return 'unsupported';
    const reg = await swReady();
    if (!reg?.pushManager) return 'unsupported';
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub.options?.applicationServerKey, key)) { try { await sub.unsubscribe(); } catch {} sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
    const r = await fetch('/api/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sub.toJSON()) });
    return r.ok ? 'saved' : 'error';
  } catch { return 'error'; }
}

// the "Turn on notifications" button: asks the phone (must come from a tap), then subscribes
export async function enablePush() {
  const p = await askAlerts();
  if (p === 'granted') await savePush();
  return p;
}

// ask the server to send a test notification to this account's devices
export async function testPush() {
  try {
    const saved = await savePush();
    const r = await fetch('/api/push/test', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    return { saved, ...d, ok: r.ok && d.ok };
  } catch { return { ok: false }; }
}
