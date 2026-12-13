'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Re-reads the page every few seconds while it is on screen (new chat messages show up without reloading)
export default function AutoRefresh({ seconds = 10 }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, seconds * 1000);
    const onShow = () => { if (document.visibilityState === 'visible') router.refresh(); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onShow); };
  }, [router, seconds]);
  return null;
}
