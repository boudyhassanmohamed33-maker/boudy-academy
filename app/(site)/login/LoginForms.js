'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import Link from 'next/link';
import { signIn } from '@/app/actions/auth';
import { pick } from '@/lib/i18n';

function Msg({ s }) {
  if (!s) return null;
  return <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>;
}

export default function LoginForms({ lang = 'en' }) {
  const t = pick(lang);
  const [inState, inAct, inPending] = useActionState(signIn, null);
  return (
    <>
      <div className="seg2" role="tablist">
        <span role="tab" aria-selected="true" className="on">{t('Sign in', 'تسجيل الدخول')}</span>
        <Link role="tab" aria-selected="false" href="/signup">{t('Create account', 'إنشاء حساب')}</Link>
      </div>
      <form action={inAct} className="panel" style={{ background: 'var(--bg)' }}>
        <label className="f">{t('Mobile number or email', 'رقم الهاتف أو البريد الإلكتروني')}<input name="id" type="text" dir="ltr" autoComplete="username" required /><Ar>أدخل رقم هاتفك أو بريدك الإلكتروني</Ar></label>
        <label className="f">{t('Password', 'كلمة المرور')}<input name="password" type="password" dir="ltr" autoComplete="current-password" required /><Ar>أدخل كلمة المرور</Ar></label>
        <Msg s={inState} />
        <button className="btn" type="submit" style={{ width: '100%' }} disabled={inPending}>{inPending ? t('Please wait…', 'برجاء الانتظار…') : t('Sign in', 'تسجيل الدخول')}</button>
        <p className="small" style={{ marginTop: 12, textAlign: 'center' }}><Link href="/forgot">{t('Forgot your password?', 'نسيت كلمة المرور؟')}</Link></p>
        <p className="small" style={{ marginTop: 4, textAlign: 'center' }}>{t('New student?', 'طالب جديد؟')} <Link href="/signup">{t('Create an account', 'أنشئ حسابًا')}</Link></p>
      </form>
    </>
  );
}
