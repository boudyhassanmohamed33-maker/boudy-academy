import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireGrader } from '@/lib/auth';
import { isTeacher } from '@/lib/roles';
import { cairo } from '@/lib/util';
import { fmtScore } from '@/lib/exams';
import Avatar from '@/components/Avatar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';

const LABEL = { in_progress: ['Answering now', '', 'يجيب الآن'], submitted: ['To grade', 'or', 'بانتظار التصحيح'], graded: ['Graded', 'ok', 'تم التصحيح'] };

export default async function ExamResults({ params }) {
  const { lang, t } = await getT();
  const { sb, profile } = await requireGrader();
  const { id } = await params;
  const { data: e } = await sb.from('exams').select('id, title, subjects(name)').eq('id', id).maybeSingle();
  if (!e) notFound();
  const { data: list } = await sb.from('exam_attempts')
    .select('id, status, started_at, submitted_at, late, total, auto_score, max_score, student:profiles!exam_attempts_student_id_fkey(id, full_name, email, avatar_path)')
    .eq('exam_id', id).order('submitted_at', { ascending: false, nullsFirst: false });
  const order = { submitted: 0, in_progress: 1, graded: 2 };
  const rows = [...(list || [])].sort((a, b) => order[a.status] - order[b.status]);
  return (
    <div className="band"><div className="wrap">
      <p><Link href={isTeacher(profile) ? `/staff/exams/${id}` : '/staff/exams'}>‹ {isTeacher(profile) ? t('Back to the exam', 'العودة إلى الاختبار') : t('All exams', 'كل الاختبارات')}</Link></p>
      <h2>Results: {e.title}</h2>
      <p className="mut">{e.subjects?.name} · {rows.length} student(s) · {rows.filter((r) => r.status === 'submitted').length} waiting for grading</p>
      {!rows.length ? <div className="empty"><h3>{t('No one has started this exam yet', 'لم يبدأ أحد هذا الاختبار بعد')}</h3></div> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Student', 'الطالب')}</th><th>{t('Status', 'الحالة')}</th><th>{t('Score', 'الدرجة')}</th><th>{t('Handed in', 'تم التسليم')}</th><th></th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Avatar id={r.student?.id} path={r.student?.avatar_path} name={r.student?.full_name} size={32} /><span><b>{r.student?.full_name || t('Student', 'طالب')}</b><br /><span className="small mut">{r.student?.email}</span></span></span></td>
                <td><span className={`tag ${LABEL[r.status][1]}`}>{lang === 'ar' ? LABEL[r.status][2] : LABEL[r.status][0]}</span>{r.late && <> <span className="tag bad">{t('Late', 'متأخر')}</span></>}</td>
                <td>{r.status === 'graded' ? `${fmtScore(r.total)} / ${fmtScore(r.max_score)}` : r.status === 'submitted' ? `${t('MCQ', 'الاختياري')} ${fmtScore(r.auto_score)} / ${fmtScore(r.max_score)}` : '–'}</td>
                <td className="small">{r.submitted_at ? cairo(r.submitted_at, lang) : t('Started ', 'بدأ ') + cairo(r.started_at, lang)}</td>
                <td>{r.status !== 'in_progress' ? <Link className="btn sm" href={`/staff/exams/attempt/${r.id}`}>{r.status === 'submitted' ? t('Grade', 'تصحيح') : t('Open', 'فتح')}</Link> : <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/exams/attempt/${r.id}`}>{t('Open', 'فتح')}</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div></div>
  );
}
