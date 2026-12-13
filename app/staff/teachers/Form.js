'use client';
import { useActionState } from 'react';
import { createTeacher } from '@/app/actions/staff';
export default function Form() {
  const [s, act, pending] = useActionState(createTeacher, null);
  return (
    <form action={act} className="panel">
      <h2>New teacher account</h2>
            <label className="f">Name<input name="full_name" required /></label>
      <label className="f">Email<input name="email" type="email" dir="ltr" required /></label>
      <label className="f">Mobile<input name="phone" type="tel" /></label>
      <label className="f">Temporary password <small>min. 10</small><input name="password" type="text" minLength={10} autoComplete="off" required /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>Create account</button>
    </form>
  );
}
