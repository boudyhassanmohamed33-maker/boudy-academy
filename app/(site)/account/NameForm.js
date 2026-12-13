'use client';
import { useActionState } from 'react';
import { updateName } from '@/app/actions/student';
export default function NameForm({ name }) {
  const [s, act, pending] = useActionState(updateName, null);
  return (
    <form action={act}>
      <label className="f">الاسم<input name="full_name" defaultValue={name} /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn sm" disabled={pending}>حفظ</button>
    </form>
  );
}
