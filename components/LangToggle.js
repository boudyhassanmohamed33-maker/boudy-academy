'use client';
import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setLang } from '@/app/actions/lang';

// Small EN / ع switch. Shows the language you would switch to.
export default function LangToggle({ lang, className = 'langbtn' }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const next = lang === 'ar' ? 'en' : 'ar';
  return (
    <button type="button" className={className} disabled={busy} lang={next} aria-label={next === 'ar' ? 'العربية' : 'English'}
      onClick={() => start(async () => { await setLang(next); router.refresh(); })}>
      {next === 'ar' ? 'العربية' : 'English'}
    </button>
  );
}
