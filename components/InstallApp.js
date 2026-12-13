'use client';
import { useEffect, useState } from 'react';

const KEY = 'boudyInstallHidden';
const hiddenRecently = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < 14 * 864e5; } catch { return false; } };

// Registers the service worker and shows a small "install the app" hint (Android) or Share → Add to Home Screen (iPhone).
export default function InstallApp() {
  const [evt, setEvt] = useState(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone || hiddenRecently()) return;
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isIos) { setIos(true); setShow(true); return; }
    const onPrompt = (e) => { e.preventDefault(); setEvt(e); setShow(true); };
    const onInstalled = () => setShow(false);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  if (!show) return null;
  const hide = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} setShow(false); };
  const install = async () => { if (!evt) return; evt.prompt(); await evt.userChoice.catch(() => null); setEvt(null); setShow(false); };

  return (
    <div className="install" role="dialog" aria-label="ثبّت التطبيق">
      <img src="/icons/icon-192.png" alt="" width="44" height="44" />
      <div>
        <b>ثبّت تطبيق BoUdy Academy</b>
        {ios
          ? <p>اضغط زرار المشاركة <span aria-hidden="true">⬆</span> تحت، وبعدين «إضافة إلى الشاشة الرئيسية».</p>
          : <p>هيتفتح زي أي تطبيق من الشاشة الرئيسية، من غير ما تدوّر على اللينك.</p>}
      </div>
      <div className="acts">
        {!ios && <button className="btn sm" type="button" onClick={install}>تثبيت</button>}
        <button className="x" type="button" onClick={hide} aria-label="قفل">×</button>
      </div>
    </div>
  );
}
