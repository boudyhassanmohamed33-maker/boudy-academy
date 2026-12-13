import { requireStaff } from '@/lib/auth';
import { getT } from '@/lib/lang';
import AcademyInbox from '@/components/AcademyInbox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Academy messages' };

// Messages from the academy to a team member (teachers, assistants, the admin team). Read only.
export default async function StaffInbox() {
  const { sb } = await requireStaff();
  const { lang, t } = await getT();
  return <AcademyInbox sb={sb} lang={lang} t={t} back={{ href: '/staff', label: t('‹ Home', '‹ الرئيسية') }} />;
}
