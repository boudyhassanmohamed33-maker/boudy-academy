'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { setNewPassword } from '@/app/actions/auth';
import { pick } from '@/lib/i18n';
export default function Form({ lang = 'en' }) {
  const t = pick(lang);
  const [s, act, pending] = useActionState(setNewPassword, null);
  return (
    <form action={act} className="panel">
      <label className="f">{t('New password', 'كلمة المرور الجديدة')}<input dir="ltr" name="password" type="password" minLength={8} autoComplete="new-password" required /><Ar>كلمة مرور جديدة، ثمانية أحرف على الأقل</Ar></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{t('Save', 'حفظ')}</button>
    </form>
  );
}
