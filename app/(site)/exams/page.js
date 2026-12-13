import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { examState, fmtScore } from '@/lib/exams';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Exams' };

// The student's exams: only exams of courses opened for them (the database decides)
export default async function Exams() {
  const { sb, user, profile } = await requireStudent();
  const { lang, t } = await getT();
  if (profile.role !== 'student') {
    return <div className="band"><div className="wrap"><p className="panel">Exams for students are listed here. Team members build exams in the <Link href="/staff/exams">team area</Link>.</p></div></div>;
  }
  const [{ data: exams }, { data: mine }] = await Promise.all([
    sb.from('exams').select('id, title, opens_at, closes_at, duration_min, published, subjects(name)').order('created_at', { ascending: false }),
    sb.from('exam_attempts').select('exam_id, status, total, max_score, auto_score').eq('student_id', user.id),
  ]);
  const att = Object.fromEntries((mine || []).map((a) => [a.exam_id, a]));
  const now = Date.now();
  return (
    <div className="band"><div className="wrap">
      <h1 style={{ marginBottom: 4 }}>{t('Exams', 'الاختبارات')}</h1>
      <Ar>امتحانات المواد المتاحة لك</Ar>
      {!exams?.length ? (
        <div className="empty" style={{ marginTop: 18 }}><h3>{t('No exams yet', 'لا توجد اختبارات بعد')}</h3><p className="mut">{t('Exams of your courses will appear here when the team opens them.', 'ستظهر هنا اختبارات كورساتك عندما يتيحها الفريق.')}</p></div>
      ) : (
        <div className="exlist" style={{ marginTop: 18 }}>
          {exams.map((e) => {
            const a = att[e.id];
            const st = examState(e, now, lang);
            let label = st.t, cls = st.c;
            if (a?.status === 'graded') { label = `${t('Grade:', 'الدرجة:')} ${fmtScore(a.total)} / ${fmtScore(a.max_score)}`; cls = 'ok'; }
            else if (a?.status === 'submitted') { label = t('Handed in · waiting for grading', 'تم التسليم · بانتظار التصحيح'); cls = 'or'; }
            else if (a?.status === 'in_progress' && st.open) { label = t('In progress', 'جارٍ الحل'); cls = 'or'; }
            return (
              <Link className="exrow" key={e.id} href={`/exams/${e.id}`}>
                <span><h3>{e.title}</h3><span className="small mut">{e.subjects?.name}{e.duration_min ? ` · ${e.duration_min} ${t('minutes', 'دقيقة')}` : ''}</span></span>
                <span className="meta"><span className={`tag ${cls}`}>{label}</span></span>
              </Link>
            );
          })}
        </div>
      )}
    </div></div>
  );
}
