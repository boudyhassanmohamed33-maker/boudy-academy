import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import Form from './Form';
export const metadata = { title: 'Change password' };
export default async function Pw() {
  await requireStudent();
  const { lang, t } = await getT();
  return <div className="band"><div className="wrap auth"><h2>{t('New password', 'كلمة مرور جديدة')}</h2><Form lang={lang} /></div></div>;
}
