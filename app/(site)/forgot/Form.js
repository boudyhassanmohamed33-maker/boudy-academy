'use client';
import Ar from '@/components/Ar';
import { useActionState, useState, startTransition } from 'react';
import { forgotPassword } from '@/app/actions/auth';
import { pick } from '@/lib/i18n';

// Accepts the email or the mobile number the student registered with, and keeps it after an error.
export default function Form({ lang = 'en' }) {
  const t = pick(lang);
  const [s, act, pending] = useActionState(forgotPassword, null);
  const [id, setId] = useState('');
  const onSubmit = (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.set('email', id.trim());
    startTransition(() => act(fd));
  };
  return (
    <form onSubmit={onSubmit} className="panel" noValidate>
      <div className={`f fx ${s?.error ? 'is-bad' : ''}`}>
        <label htmlFor="fg-id">{t('Email or mobile number', 'البريد الإلكتروني أو رقم الهاتف')}</label>
        <span className="ifield"><input id="fg-id" dir="ltr" value={id} onChange={(e) => setId(e.target.value)} type="text" inputMode="email" autoComplete="username" /></span>
        {s?.error ? <span className="fxhint" role="alert">{s.error}</span> : <Ar>أدخل بريدك الإلكتروني أو رقم هاتفك لاستلام رابط تغيير كلمة المرور</Ar>}
      </div>
      {s?.ok && <p className="okmsg" role="status">{s.ok}</p>}
      <button className="btn sbtn" disabled={pending || !id.trim()} style={{ width: '100%' }}>
        {pending ? <><span className="spin" aria-hidden="true" />{t('Sending…', 'جارٍ الإرسال…')}</> : t('Send reset link', 'إرسال رابط الاستعادة')}
      </button>
    </form>
  );
}
