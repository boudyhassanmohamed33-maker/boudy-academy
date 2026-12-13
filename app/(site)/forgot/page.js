import Form from './Form';
import { getT } from '@/lib/lang';
export const metadata = { title: 'Reset password' };
export default async function Forgot() {
  const { lang, t } = await getT();
  return <div className="band"><div className="wrap auth"><h2>{t('Reset your password', 'استعادة كلمة المرور')}</h2><Form lang={lang} /></div></div>;
}
