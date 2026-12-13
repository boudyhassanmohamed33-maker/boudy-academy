'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { forgotPassword } from '@/app/actions/auth';
export default function Form() {
  const [s, act, pending] = useActionState(forgotPassword, null);
  return (
    <form action={act} className="panel">
      <label className="f">Email<input name="email" type="email" required /><Ar>أدخل بريدك الإلكتروني لاستلام رابط تغيير كلمة المرور</Ar></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>Send reset link</button>
    </form>
  );
}
