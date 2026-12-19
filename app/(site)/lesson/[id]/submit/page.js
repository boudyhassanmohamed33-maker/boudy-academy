import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairoDate } from '@/lib/util';
import { withdrawHomework } from '@/app/actions/submissions';
import { ITEM_KIND, ITEM_ICON, itemHref } from '@/lib/contentKinds';
import ConfirmButton from '@/components/Confirm';
import SubmitForm from './SubmitForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Hand in' };

// One lecture's hand-in page: the homework, the hand-in box, and what the student has sent so far.
export default async function SubmitPage({ params }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb, user } = await requireStudent();
  const { lang, t } = await getT();
  const { data: l } = await sb.from('lessons').select('id, title, subject_id, subjects(name)').eq('id', id).maybeSingle();
  if (!l) notFound();
  const [{ data: can }, { data: hw }, { data: mine }] = await Promise.all([
    sb.rpc('can_submit_lesson', { p_student: user.id, p_lesson: id }),
    sb.from('content_items').select('id, kind, title').eq('lesson_id', id).in('kind', ['homework', 'homework_solution', 'homework_video']).order('position'),
    sb.from('lesson_submissions').select('id, body, files, files_removed_at, status, mark, feedback, created_at').eq('lesson_id', id).eq('student_id', user.id).order('created_at', { ascending: false }),
  ]);
  const ST = { sent: t('Sent', 'تم الإرسال'), seen: t('Graded', 'تم التصحيح'), returned: t('Returned with notes', 'أُعيد بملاحظات') };
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>
      <Link className="back" href={`/subjects/${l.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {l.subjects?.name}</Link>
      <h2>{t('Hand in', 'التسليم')}: {l.title}</h2>
      {!!hw?.length && (
        <div className="res" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          {hw.map((it) => <Link key={it.id} className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href={itemHref(it)}>{ITEM_ICON[it.kind]} {it.title || t(...ITEM_KIND[it.kind])}</Link>)}
        </div>
      )}
      <p className="small mut" style={{ margin: '0 0 10px' }}>{t('After your homework is graded, your files are deleted from the site within 24 hours. Your mark and the notes stay. Keep a copy of your work on your phone.', 'بعد تصحيح الواجب تُحذف ملفاتك من الموقع خلال 24 ساعة، وتبقى الدرجة والملاحظات. احتفظ بنسخة من واجبك على هاتفك.')}</p>
      {can === true ? <SubmitForm lessonId={id} studentId={user.id} />
        : <p className="panel mut">{t('This lesson is not open for hand-ins.', 'هذا الدرس غير متاح للتسليم.')}</p>}
      <h3 style={{ marginTop: 22 }}>{t('What you sent', 'ما أرسلته')}</h3>
      {!mine?.length ? <p className="mut">{t('Nothing yet.', 'لا شيء بعد.')}</p> : (
        <div className="stack">
          {mine.map((s) => (
            <div className="panel" key={s.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <span className="small mut">{cairoDate(s.created_at, lang)}</span>
                <span className={`tag ${s.status === 'sent' ? '' : 'openok'}`}>{ST[s.status]}</span>
              </div>
              {s.body && <p style={{ whiteSpace: 'pre-wrap' }}>{s.body}</p>}
              {!!s.files?.length && (s.files_removed_at
                ? <p className="small mut">{t('Your files were deleted from the site after grading.', 'حُذفت ملفاتك من الموقع بعد التصحيح.')}</p>
                : <p className="res">{s.files.map((_, i) => <a key={i} href={`/api/file/submission/${s.id}?i=${i}`} target="_blank" rel="noopener noreferrer">{t('File', 'ملف')} {i + 1}</a>)}</p>)}
              {s.mark && <p><b>{t('Mark', 'الدرجة')}:</b> {s.mark}</p>}
              {s.feedback && <p><b>{t('Teacher notes', 'ملاحظات المدرس')}:</b> {s.feedback}</p>}
              {s.status === 'sent' && <form action={withdrawHomework}><input type="hidden" name="id" value={s.id} /><ConfirmButton>{t('Take back', 'سحب التسليم')}</ConfirmButton></form>}
            </div>
          ))}
        </div>
      )}
    </div></div>
  );
}
