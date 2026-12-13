import { signOut } from '@/app/actions/auth';
import { getT } from '@/lib/lang';
export const metadata = { title: 'Account suspended' };
export default async function Blocked() {
  const { t } = await getT();
  return (
    <div className="band"><div className="wrap auth">
      <h2>{t('This account has been suspended', 'تم إيقاف هذا الحساب')}</h2>
      <p className="mut">{t('Please contact the academy administration.', 'برجاء التواصل مع إدارة الأكاديمية.')}</p>
      <form action={signOut}><button className="btn dark">{t('Sign out', 'تسجيل الخروج')}</button></form>
    </div></div>
  );
}
