import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import LoginForms from './LoginForms';

export const metadata = { title: 'تسجيل الدخول' };

export default async function LoginPage({ searchParams }) {
  const { user } = await getMe();
  if (user) redirect('/subjects');
  const sp = await searchParams;
  return (
    <div className="band wz">
      <Wm kind="tile" style={{ color: 'var(--ink)', opacity: 0.035 }} />
      <Wm style={{ color: '#fc7300', opacity: 0.07, width: 520, aspectRatio: '377/340', top: 40, right: -120, transform: 'rotate(10deg)' }} />
      <div className="wrap auth">
        <span className="logo"><img src="/logo.svg" alt="BoUdy Academy" /></span>
        {sp?.e === 'link' && <p className="err" style={{ marginTop: 12 }}>اللينك ده انتهى أو اتستخدم قبل كده.</p>}
        <LoginForms startTab={sp?.tab} />
      </div>
    </div>
  );
}
