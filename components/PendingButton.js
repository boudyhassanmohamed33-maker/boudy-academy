'use client';
import { useFormStatus } from 'react-dom';
import { useT } from '@/components/LangCtx';

// A submit button that shows it is working (sending a batch of e-mails can take a few seconds)
export default function PendingButton({ children, className = 'btn sm', confirm }) {
  const t = useT();
  const { pending } = useFormStatus();
  return (
    <button className={className} disabled={pending} onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>
      {pending ? t('Sending…', 'جارٍ الإرسال…') : children}
    </button>
  );
}
