'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';

// the student's invite link: copy it, or send it on WhatsApp (or the phone's share sheet)
export default function ShareLink({ url, text }) {
  const t = useT();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch {}
  };
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ text, url }); return; } catch { return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`, '_blank', 'noopener');
  };
  return (
    <div className="sharelink">
      <code dir="ltr">{url}</code>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn sm" onClick={copy}>{done ? t('Copied', 'تم النسخ') : t('Copy the link', 'نسخ الرابط')}</button>
        <a className="btn sm ghost" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noopener noreferrer">{t('Send on WhatsApp', 'إرسال على واتساب')}</a>
        <button type="button" className="btn sm ghost" onClick={share}>{t('Share', 'مشاركة')}</button>
      </div>
    </div>
  );
}
