'use client';
import { useActionState } from 'react';
import { useT } from './LangCtx';

// A small form for a server action that answers { ok } or { error }.
// confirm: a question shown before sending (e.g. for a payout or a removal).
export default function ActForm({ action, children, submit, confirm, className = 'cform', btn = 'btn sm', style }) {
  const t = useT();
  const [st, act, pending] = useActionState(action, null);
  return (
    <form action={act} className={className} style={style}>
      {children}
      {st && (st.error || st.ok) && <p className={st.error ? 'err' : 'okmsg'} style={{ margin: '6px 0' }}>{st.error || st.ok}</p>}
      <button className={btn} disabled={pending} onClick={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : submit ?? t('Save', 'حفظ')}</button>
    </form>
  );
}
