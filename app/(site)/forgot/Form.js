'use client';
import { useActionState } from 'react';
import { forgotPassword } from '@/app/actions/auth';
export default function Form() {
  const [s, act, pending] = useActionState(forgotPassword, null);
  return (
    <form action={act} className="panel">
      <label className="f">الإيميل<input name="email" type="email" dir="ltr" required /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>ابعتلي لينك</button>
    </form>
  );
}
