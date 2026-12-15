import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { homeFor } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { Logo } from '@/components/Marks';
import LoginForms from './LoginForms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }) {
  const { user, profile } = await getMe();
  if (user) redirect(homeFor(profile));
  const sp = await searchParams;
  // the old "Create account" tab now has its own page
  if (sp?.tab === 'up') redirect(sp?.track === 'school' || sp?.track === 'uni' ? `/signup?track=${sp.track}` : '/signup');
  const { lang, t } = await getT();
  return (
    <div className="band authwrap" style={{ background: 'var(--soft)' }}>
      <div className="wrap auth">
        <Logo href="/" />
        {sp?.e === 'link' && <p className="err" style={{ marginTop: 12 }}>{t('This link has expired or has already been used.', 'انتهت صلاحية هذا الرابط أو تم استخدامه من قبل.')}</p>}
        {sp?.device === 'removed' && <p className="err" style={{ marginTop: 12 }}>{t('This device was removed from your account by the academy. Sign in again on one of your own devices, or contact support.', 'قامت الأكاديمية بإزالة هذا الجهاز من حسابك. سجّل الدخول من أحد أجهزتك أو تواصل مع الدعم.')}</p>}
        {sp?.test === 'ended' && <p className="okmsg" style={{ marginTop: 12 }}>{t('The test session has ended. Sign in with your admin account.', 'انتهت جلسة التجربة. سجّل الدخول بحساب المدير.')}</p>}
        <LoginForms lang={lang} />
      </div>
    </div>
  );
}
