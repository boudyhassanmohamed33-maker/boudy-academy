'use client';
import { useActionState } from 'react';
import { setNewPassword } from '@/app/actions/auth';
export default function Form() {
  const [s, act, pending] = useActionState(setNewPassword, null);
  return (
    <form action={act} className="panel">
      <label className="f">كلمة السر الجديدة<input name="password" type="password" minLength={8} autoComplete="new-password" required /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>حفظ</button>
    </form>
  );
}
