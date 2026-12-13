import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { checkDevice } from '@/lib/devices';
import { signOut } from '@/app/actions/auth';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Device limit', robots: { index: false } };

// Shown when a student's account is already used on the most devices allowed
export default async function DeviceLimit() {
  const { sb, user, profile } = await getMe();
  if (!user) redirect('/login');
  const dev = await checkDevice(sb, profile);
  if (dev === 'ok') redirect('/dashboard');
  if (dev === 'removed') redirect('/auth/device-out');
  const { t } = await getT();
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 620 }}>
      <div className="panel">
        <h2 style={{ marginTop: 0 }}>{t('This account is already used on', 'هذا الحساب مستخدم بالفعل على')} <span dir="ltr">{profile?.max_devices || 2}</span> {t('devices', 'أجهزة')}</h2>
        <Ar>هذا الحساب مستخدم بالفعل على الحد الأقصى من الأجهزة</Ar>
        <p>{t('Each student account works on a limited number of devices. To use this device, ask the academy to remove one of your old devices, then sign in again.', 'يعمل حساب الطالب على عدد محدود من الأجهزة. لاستخدام هذا الجهاز، اطلب من الأكاديمية حذف أحد أجهزتك القديمة ثم سجّل الدخول مرة أخرى.')}</p>
        <p className="small mut">{t('Your student code:', 'كود الطالب:')} <b dir="ltr">{profile?.student_code}</b>. {t('The support numbers are on the Support page.', 'أرقام الدعم موجودة في صفحة الدعم.')}</p>
        <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a className="btn ghost" href="/support" style={{ color: 'var(--ink)' }}>{t('Support', 'الدعم')}</a>
          <form action={signOut}><button className="btn">{t('Sign out', 'تسجيل الخروج')}</button></form>
        </p>
      </div>
    </div></div>
  );
}
