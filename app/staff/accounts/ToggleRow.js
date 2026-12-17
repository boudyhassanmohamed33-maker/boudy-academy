'use client';
import { useRouter } from 'next/navigation';

// round 31: tapping an account row opens its details under it; tapping again closes them.
// Taps on the row's own links, buttons and fields keep doing their own job.
export default function ToggleRow({ href, open, children }) {
  const router = useRouter();
  const go = (e) => {
    if (e.target.closest('a, button, input, select, textarea, label, summary, details, form')) return;
    router.push(href, { scroll: false });
  };
  return <tr className={`acc-row${open ? ' acc-open' : ''}`} onClick={go}>{children}</tr>;
}
