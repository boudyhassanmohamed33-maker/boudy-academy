'use client';
import { useActionState, useState } from 'react';
import Link from 'next/link';
import { signIn, signUp } from '@/app/actions/auth';

function Msg({ s }) {
  if (!s) return null;
  return <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>;
}

export default function LoginForms({ startTab }) {
  const [tab, setTab] = useState(startTab === 'up' ? 'up' : 'in');
  const [inState, inAct, inPending] = useActionState(signIn, null);
  const [upState, upAct, upPending] = useActionState(signUp, null);
  return (
    <>
      <div className="tabs" style={{ justifyContent: 'center', marginTop: 18 }}>
        <button type="button" className={tab === 'in' ? 'on' : ''} onClick={() => setTab('in')}>تسجيل الدخول</button>
        <button type="button" className={tab === 'up' ? 'on' : ''} onClick={() => setTab('up')}>حساب جديد</button>
      </div>
      {tab === 'in' ? (
        <form action={inAct} className="panel">
          <label className="f">رقم الموبايل أو الإيميل<input name="id" type="text" autoComplete="username" required /></label>
          <label className="f">كلمة السر<input name="password" type="password" autoComplete="current-password" required /></label>
          <Msg s={inState} />
          <button className="btn" type="submit" style={{ width: '100%' }} disabled={inPending}>{inPending ? 'لحظة...' : 'دخول'}</button>
          <p className="small" style={{ marginTop: 12 }}><Link href="/forgot">نسيت كلمة السر؟</Link></p>
        </form>
      ) : (
        <form action={upAct} className="panel">
          <label className="f">الاسم بالكامل<input name="full_name" type="text" autoComplete="name" required /></label>
          <label className="f">رقم الموبايل<input name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="01xxxxxxxxx" required /></label>
          <label className="f">الإيميل <small>علشان لو نسيت كلمة السر</small><input name="email" type="email" autoComplete="email" dir="ltr" required /></label>
          <label className="f">كلمة السر <small>8 على الأقل</small><input name="password" type="password" autoComplete="new-password" minLength={8} required /></label>
          <Msg s={upState} />
          <button className="btn" type="submit" style={{ width: '100%' }} disabled={upPending}>{upPending ? 'لحظة...' : 'اعمل الحساب'}</button>
        </form>
      )}
    </>
  );
}
