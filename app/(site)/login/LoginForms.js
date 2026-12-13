'use client';
import Ar from '@/components/Ar';
import Icon from '@/components/Icon';
import { useActionState, useEffect, useRef, useState, startTransition } from 'react';
import Link from 'next/link';
import { signIn } from '@/app/actions/auth';
import { pick } from '@/lib/i18n';

// The sign-in form keeps what was typed after a wrong try, shows the problem right under its field
// and points to "Forgot password" when the password is the issue.
export default function LoginForms({ lang = 'en' }) {
  const t = pick(lang);
  const [st, act, pending] = useActionState(signIn, null);
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState(null);
  const pwRef = useRef(null);
  const idRef = useRef(null);
  useEffect(() => {
    if (!st?.error) return;
    setErr(st);
    (st.field === 'id' ? idRef : pwRef).current?.focus();
  }, [st]);
  const onSubmit = (e) => {
    e.preventDefault();
    if (!id.trim()) { setErr({ field: 'id', error: t('Enter your mobile number or email.', 'أدخل رقم هاتفك أو بريدك الإلكتروني.') }); idRef.current?.focus(); return; }
    if (!pw) { setErr({ field: 'password', error: t('Enter your password.', 'أدخل كلمة المرور.') }); pwRef.current?.focus(); return; }
    const fd = new FormData();
    fd.set('id', id.trim());
    fd.set('password', pw);
    setErr(null);
    startTransition(() => act(fd));
  };
  const bad = (f) => err && (err.field === f || (f === 'password' && !err.field));
  return (
    <>
      <div className="seg2" role="tablist">
        <span role="tab" aria-selected="true" className="on">{t('Sign in', 'تسجيل الدخول')}</span>
        <Link role="tab" aria-selected="false" href="/signup">{t('Create account', 'إنشاء حساب')}</Link>
      </div>
      <form onSubmit={onSubmit} className="panel" style={{ background: 'var(--bg)' }} noValidate>
        <div className={`f fx ${bad('id') ? 'is-bad' : ''}`}>
          <label htmlFor="li-id">{t('Mobile number or email', 'رقم الهاتف أو البريد الإلكتروني')}</label>
          <span className="ifield"><input id="li-id" ref={idRef} value={id} onChange={(e) => { setId(e.target.value); if (err?.field === 'id') setErr(null); }} type="text" dir="ltr" autoComplete="username" inputMode="email" /></span>
          {bad('id') ? <span className="fxhint" role="alert">{err.error}</span> : <Ar>أدخل رقم هاتفك أو بريدك الإلكتروني</Ar>}
        </div>
        <div className={`f fx ${bad('password') ? 'is-bad' : ''}`}>
          <label htmlFor="li-pw">{t('Password', 'كلمة المرور')}</label>
          <span className="ifield"><input id="li-pw" ref={pwRef} value={pw} onChange={(e) => { setPw(e.target.value); if (err && err.field !== 'id') setErr(null); }} type={show ? 'text' : 'password'} dir="ltr" autoComplete="current-password" />
            <button type="button" className="eyebtn" onClick={() => setShow(!show)} aria-label={show ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}><Icon n={show ? 'eyeoff' : 'eye'} /></button>
          </span>
          {bad('password') ? <span className="fxhint" role="alert">{err.error}<span className="fxlinks"><Link href="/forgot">{t('Forgot your password?', 'نسيت كلمة المرور؟')}</Link></span></span> : <Ar>أدخل كلمة المرور</Ar>}
        </div>
        <button className={`btn sbtn ${pending ? 'busy' : ''}`} type="submit" style={{ width: '100%' }} disabled={pending}>
          {pending ? <><span className="spin" aria-hidden="true" />{t('Signing you in…', 'جارٍ تسجيل الدخول…')}</> : t('Sign in', 'تسجيل الدخول')}
        </button>
        <p className="small" style={{ marginTop: 12, textAlign: 'center' }}><Link href="/forgot">{t('Forgot your password?', 'نسيت كلمة المرور؟')}</Link></p>
        <p className="small" style={{ marginTop: 4, textAlign: 'center' }}>{t('New student?', 'طالب جديد؟')} <Link href="/signup">{t('Create an account', 'أنشئ حسابًا')}</Link></p>
      </form>
    </>
  );
}
