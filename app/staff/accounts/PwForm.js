'use client';
import { useActionState } from 'react';
import { setStudentPassword } from '@/app/actions/admin';

export default function PwForm({ id }) {
  const [st, act, pending] = useActionState(setStudentPassword, null);
  return (
    <form action={act} className="pw">
      <input type="hidden" name="id" value={id} />
      <input name="password" type="text" minLength={8} maxLength={72} autoComplete="off" placeholder="New password" aria-label="New password" required />
      <button className="btn sm dark" disabled={pending}>{pending ? 'Saving…' : 'Set'}</button>
      {st?.error && <span className="small" style={{ color: 'var(--bad)', flexBasis: '100%' }}>{st.error}</span>}
      {st?.ok && <span className="small" style={{ color: 'var(--ok)', flexBasis: '100%' }}>{st.ok}</span>}
    </form>
  );
}
