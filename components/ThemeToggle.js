'use client';
import { useEffect, useState } from 'react';
import Icon from './Icon';

// Light / Navy switch. The choice is kept on this device and applied before the page paints (see the script in app/layout.js).
export default function ThemeToggle({ lang = 'en' }) {
  const [t, setT] = useState(null);
  useEffect(() => { setT(document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')); }, []);
  const pick = (v) => {
    setT(v);
    document.documentElement.dataset.theme = v;
    try { localStorage.setItem('ba-theme', v); } catch {}
  };
  const ar = lang === 'ar';
  return (
    <div className="theme" role="group" aria-label={ar ? 'المظهر' : 'Theme'}>
      <button type="button" className={t === 'light' ? 'on' : ''} aria-pressed={t === 'light'} onClick={() => pick('light')}><Icon n="sun" />{ar ? 'فاتح' : 'Light'}</button>
      <button type="button" className={t === 'dark' ? 'on' : ''} aria-pressed={t === 'dark'} onClick={() => pick('dark')}><Icon n="moon" />{ar ? 'داكن' : 'Navy'}</button>
    </div>
  );
}
