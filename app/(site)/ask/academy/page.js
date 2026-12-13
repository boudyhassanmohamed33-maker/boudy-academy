import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import AcademyInbox from '@/components/AcademyInbox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Academy' };

// Messages from the academy to this student. Read only.
export default async function AcademyPage() {
  const { sb, profile } = await requireStudent();
  const { lang, t } = await getT();
  if (profile.role !== 'student') return <div className="band"><div className="wrap"><p className="panel">{t('This page is for students.', 'هذه الصفحة للطلاب.')}</p></div></div>;
  return (
    <AcademyInbox sb={sb} lang={lang} t={t} back={{ href: '/ask', label: t('‹ Messages', '‹ الرسائل') }}
      endnote={<>{t('Questions about a lecture? ', 'عندك سؤال في محاضرة؟ ')}<Link href="/ask">{t('Start a chat with the team', 'ابدأ محادثة مع الفريق')}</Link></>} />
  );
}
