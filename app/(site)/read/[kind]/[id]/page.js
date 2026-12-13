import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { courseFile, readerMark, READER_KINDS } from '@/lib/files';
import PdfReader from '@/components/PdfReader';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Read', robots: { index: false } };

// Course PDFs open here, inside the site: page by page, with the student's code across every page.
export default async function Read({ params }) {
  const { kind, id } = await params;
  if (!READER_KINDS.includes(kind)) notFound();
  const { user, profile } = await requireStudent();
  const f = await courseFile(kind, id, user.id);
  if (!f.ok) notFound();
  const { lang, t } = await getT();
  return (
    <div className="band" style={{ paddingTop: 12 }}>
      <div className="wrap" style={{ maxWidth: 980 }}>
        <Link className="back" href={f.subjectId ? `/subjects/${f.subjectId}` : '/dashboard'} style={{ color: 'var(--mut)' }}>{t('‹ Back to course', '› العودة إلى الكورس')}</Link>
        <PdfReader src={`/api/pdf/${kind}/${id}`} mark={readerMark(profile)} lang={lang} title={f.title || t('Course file', 'ملف الكورس')} driveId={f.driveId || null} />
        <p className="small mut" style={{ marginTop: 10 }}>{t('This file is for your own study. Your student code is printed on every page.', 'هذا الملف لمذاكرتك الشخصية فقط، وكود الطالب الخاص بك مطبوع على كل صفحة.')}</p>
      </div>
    </div>
  );
}
