'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';

// a small "Copy" button for one piece of text (a link, a code)
export default function CopyBtn({ text, label }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(String(text || '')); setDone(true); setTimeout(() => setDone(false), 1800); } catch {}
  };
  return <button type="button" className="btn sm ghost copybtn" onClick={copy}>{done ? t('Copied ✓', 'تم النسخ ✓') : label || t('Copy', 'نسخ')}</button>;
}
