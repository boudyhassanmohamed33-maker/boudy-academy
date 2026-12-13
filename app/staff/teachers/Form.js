'use client';
import { useActionState } from 'react';
import { createTeacher } from '@/app/actions/staff';
import { useT } from '@/components/LangCtx';
export default function Form() {
  const t = useT();
  const [s, act, pending] = useActionState(createTeacher, null);
  return (
    <form action={act} className="panel">
      <h2>{t('New teacher account', 'حساب مدرس جديد')}</h2>
            <label className="f">{t('Name', 'الاسم')}<input name="full_name" required /></label>
      <label className="f">{t('Email', 'البريد الإلكتروني')}<input name="email" type="email" dir="ltr" required /></label>
      <label className="f">{t('Mobile', 'الهاتف')}<input name="phone" type="tel" /></label>
      <label className="f">{t('Temporary password', 'كلمة مرور مؤقتة')}{' '}<small>{t('min. 10', '10 أحرف على الأقل')}</small><input name="password" type="text" minLength={10} autoComplete="off" required /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>{t('Create account', 'إنشاء الحساب')}</button>
    </form>
  );
}
