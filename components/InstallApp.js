'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';

const DONE = 'boudyInstalled';
const SKIP = 'boudyInstallSkip';
const get = (s, k) => { try { return s.getItem(k); } catch { return null; } };
const set = (s, k, v) => { try { s.setItem(k, v); } catch {} };
// tells the notifications card that this card is gone, so it may show next
const closed = () => { try { window.dispatchEvent(new Event('ba-install-closed')); } catch {} };

const ShareIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5v10h14V11h-1" /></svg>
);
const DotsIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="5" r="2" fill="currentColor" /><circle cx="12" cy="12" r="2" fill="currentColor" /><circle cx="12" cy="19" r="2" fill="currentColor" /></svg>
);
const PlusIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 8v8M8 12h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
);

// Registers the service worker. On phones only, shows an animated card with the steps to add the site
// to the home screen (iPhone: Safari Share → Add to Home Screen; Android: Install button or Chrome menu ⋮).
// It shows on every visit until the site is installed; the × hides it for this visit only.
// Inside the installed app, and on computers, it never shows.
export default function InstallApp() {
  const t = useT();
  const [kind, setKind] = useState(null); // 'ios' | 'ios-other' | 'android'
  const [evt, setEvt] = useState(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) { set(localStorage, DONE, '1'); return; }
    if (get(localStorage, DONE) === '1' || get(sessionStorage, SKIP) === '1') return;
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    if (!ios && !android) return; // computers: no banner
    const onPrompt = (e) => { e.preventDefault(); setEvt(e); };
    const onInstalled = () => { set(localStorage, DONE, '1'); setKind(null); closed(); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (ios) {
      const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram|Line|Snapchat|TikTok/i.test(ua);
      setKind(safari ? 'ios' : 'ios-other');
    } else setKind('android');
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  useEffect(() => {
    if (!kind) return;
    const id = setInterval(() => setStep((s) => (s + 1) % 3), 1800);
    return () => clearInterval(id);
  }, [kind]);

  if (!kind) return null;
  const hide = () => { set(sessionStorage, SKIP, '1'); setKind(null); closed(); };
  const install = async () => {
    if (!evt) return;
    evt.prompt();
    const r = await evt.userChoice.catch(() => null);
    setEvt(null);
    if (r?.outcome === 'accepted') { set(localStorage, DONE, '1'); setKind(null); closed(); }
  };

  const steps = kind === 'android'
    ? [
      { i: <DotsIcon />, txt: t('Tap the menu ⋮ at the top of Chrome', 'اضغط على القائمة ⋮ أعلى متصفح Chrome') },
      { i: <PlusIcon />, txt: t('Choose “Install app” (or “Add to Home screen” and keep the name BoUdy Academy)', 'اختر "تثبيت التطبيق" (أو "إضافة إلى الشاشة الرئيسية" مع ترك الاسم BoUdy Academy كما هو)') },
      { i: <img src="/icons/icon-192.png" alt="" width="18" height="18" />, txt: t('Open BoUdy Academy from your home screen', 'افتح BoUdy Academy من الشاشة الرئيسية') },
    ]
    : [
      { i: <ShareIcon />, txt: t('Tap the Share button in Safari', 'اضغط زر المشاركة في Safari') },
      { i: <PlusIcon />, txt: t('Scroll and tap “Add to Home Screen”', 'مرّر واضغط "إضافة إلى الشاشة الرئيسية"') },
      { i: <img src="/icons/icon-192.png" alt="" width="18" height="18" />, txt: t('Keep the name BoUdy Academy, tap “Add”, then open it from your home screen', 'اترك الاسم BoUdy Academy كما هو، واضغط "إضافة" ثم افتحه من الشاشة الرئيسية') },
    ];

  return (
    <div className={`install ${kind}`} role="dialog" aria-label={t('Add BoUdy Academy to your phone', 'أضف BoUdy Academy إلى هاتفك')}>
      <div className="ihead">
        <img className="iicon" src="/icons/icon-192.png" alt="" width="44" height="44" />
        <div className="ititle">
          <b>{t('Add BoUdy Academy to your phone', 'أضف BoUdy Academy إلى هاتفك')}</b>
          <small>{t('Open it like an app and get notifications.', 'افتحه كتطبيق ووصلك الإشعارات.')}</small>
        </div>
        <button className="x" type="button" onClick={hide} aria-label={t('Close for now', 'إغلاق الآن')}>×</button>
      </div>
      {kind === 'ios-other' ? (
        <p className="inote">{t('On iPhone this works in Safari only: open this page in Safari, then follow the steps.', 'على الآيفون يعمل هذا من Safari فقط: افتح هذه الصفحة في Safari ثم اتبع الخطوات.')}</p>
      ) : kind === 'android' && evt ? (
        <button className="btn iinstall" type="button" onClick={install}>{t('Install the app', 'تثبيت التطبيق')}</button>
      ) : null}
      {!(kind === 'android' && evt) && (
        <ol className="isteps">
          {steps.map((s, k) => (
            <li key={k} className={k === step ? 'on' : ''}><span className="ino">{k + 1}</span><span className="iic">{s.i}</span><span>{s.txt}</span></li>
          ))}
        </ol>
      )}
      {kind === 'ios' && <span className="iarrow" aria-hidden="true" />}
    </div>
  );
}
