'use client';
import { useEffect, useState } from 'react';
import { useT } from '@/components/LangCtx';

const SOURCES = ['whatsapp', 'facebook', 'instagram', 'tiktok', 'telegram', 'youtube', 'other'];

// Builds a share link that counts visits and sign-ups for a referral code and a campaign
export default function LinkBuilder({ codes = [] }) {
  const t = useT();
  const [origin, setOrigin] = useState('');
  const [code, setCode] = useState(codes[0] || '');
  const [source, setSource] = useState('whatsapp');
  const [campaign, setCampaign] = useState('');
  const [page, setPage] = useState('/');
  const [copied, setCopied] = useState(false);
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const p = new URLSearchParams();
  if (code) p.set('ref', code);
  p.set('utm_source', source);
  const camp = campaign.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (camp) p.set('utm_campaign', camp);
  const link = `${origin}${page}?${p}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };
  return (
    <div className="linkb">
      <div className="row2">
        <label className="f">{t('Your code', 'الكود الخاص بك')}
          <select value={code} onChange={(e) => setCode(e.target.value)}>
            <option value="">{t('No code', 'بدون كود')}</option>
            {codes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select></label>
        <label className="f">{t('Where you will post it', 'أين ستنشره')}
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select></label>
      </div>
      <div className="row2">
        <label className="f">{t('Campaign name', 'اسم الحملة')}{' '}<small>{t('optional, English letters', 'اختياري، بحروف إنجليزية')}</small>
          <input value={campaign} onChange={(e) => setCampaign(e.target.value)} maxLength={60} dir="ltr" placeholder="midterm-2027" /></label>
        <label className="f">{t('Page', 'الصفحة')}
          <select value={page} onChange={(e) => setPage(e.target.value)}>
            <option value="/">{t('Home page', 'الصفحة الرئيسية')}</option>
            <option value="/offer">{t('What we offer', 'ماذا نقدم')}</option>
            <option value="/signup">{t('Sign up', 'إنشاء حساب')}</option>
          </select></label>
      </div>
      <div className="linkout" dir="ltr"><code>{origin ? link : '…'}</code></div>
      <button type="button" className="btn sm" onClick={copy} disabled={!origin}>{copied ? t('Copied ✓', 'تم النسخ ✓') : t('Copy link', 'نسخ الرابط')}</button>
    </div>
  );
}
