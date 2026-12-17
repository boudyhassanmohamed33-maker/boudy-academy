import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { courseFile, readerMark, READER_KINDS } from '@/lib/files';
import PdfReader from '@/components/PdfReader';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Read', robots: { index: false } };

// Course PDFs open here, inside the site: page by page, with the academy logo at the top-left of every page.
// University files also carry the student's code; prep and secondary files print freely with the logo only.
export default async function Read({ params }) {
  const { kind, id } = await params;
  if (!READER_KINDS.includes(kind)) notFound();
  const { sb, user, profile } = await requireStudent();
  const f = await courseFile(kind, id, user.id);
  if (!f.ok) notFound();
  const { lang, t } = await getT();
  let print = null;
  if (f.subjectId && profile.role === 'student') {
    // printing is asked for and approved one PDF file at a time (an older whole-course approval still counts)
    // prep and secondary (Thanaweya Amma) students print freely, with no request and no student code
    const [{ data: fileReq }, { data: courseReq }, { data: free }] = await Promise.all([
      sb.from('print_requests').select('status').eq('student_id', user.id).eq('file_kind', kind).eq('file_id', id).maybeSingle(),
      sb.from('print_requests').select('status').eq('student_id', user.id).eq('subject_id', f.subjectId).is('file_id', null).eq('status', 'approved').maybeSingle(),
      sb.rpc('print_free', { p_subject: f.subjectId }),
    ]);
    print = free === true ? { kind, id, can: true, free: true, status: null }
      : { kind, id, can: fileReq?.status === 'approved' || !!courseReq, status: fileReq?.status || null };
  }
  const free = print?.free === true;
  return (
    <div className="band readband" style={{ paddingTop: 12 }}>
      <link rel="modulepreload" href="/pdfjs/pdf.min.mjs" />
      <link rel="prefetch" href="/pdfjs/pdf.worker.min.mjs" />
      <div className="wrap" style={{ maxWidth: 1400 }}>
        <Link className="back" href={f.subjectId ? `/subjects/${f.subjectId}` : '/dashboard'} style={{ color: 'var(--mut)' }}>{t('‹ Back to course', '‹ العودة إلى الكورس')}</Link>
        <PdfReader src={`/api/pdf/${kind}/${id}`} mark={free ? '' : readerMark(profile)} lang={lang} title={f.title || t('Course file', 'ملف الكورس')} driveId={f.driveId || null} print={print} back={f.subjectId ? `/subjects/${f.subjectId}` : '/dashboard'} />
        <p className="small mut" style={{ marginTop: 10 }}>{free
          ? t('This file is for your own study. You can print it whenever you like.', 'هذا الملف لمذاكرتك الشخصية، ويمكنك طباعته في أي وقت.')
          : t('This file is for your own study. Your student code is on every page, also when printed.', 'هذا الملف لمذاكرتك الشخصية فقط، وكود الطالب الخاص بك على كل صفحة، حتى عند الطباعة.')}</p>
      </div>
    </div>
  );
}
