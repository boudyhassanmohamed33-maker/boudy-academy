'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { forgotPassword } from '@/app/actions/auth';
import { pick } from '@/lib/i18n';
export default function Form({ lang = 'en' }) {
  const t = pick(lang);
  const [s, act, pending] = useActionState(forgotPassword, null);
  return (
    <form action={act} className="panel">
      <label className="f">{t('Email', 'البريد الإلكتروني')}<input dir="ltr" name="email" type="email" required /><Ar>أدخل بريدك الإلكتروني لاستلام رابط تغيير كلمة المرور</Ar></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{t('Send reset link', 'إرسال رابط الاستعادة')}</button>
    </form>
  );
}
