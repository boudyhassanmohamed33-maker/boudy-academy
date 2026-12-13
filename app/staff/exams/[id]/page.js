import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { examState } from '@/lib/exams';
import { isoToCairo } from '@/lib/cairoTime';
import { deleteExam, deleteQuestion, moveQuestion } from '@/app/actions/exams';
import ConfirmButton from '@/components/Confirm';
import QuestionText from '@/components/QuestionText';
import ExamSettings from './ExamSettings';
import AddQuestion from './AddQuestion';
import ExplainForm from './ExplainForm';
import { signMany } from '@/lib/media';
import { getT } from '@/lib/lang';
import { trackName } from '@/lib/tracks';

export const dynamic = 'force-dynamic';

export default async function EditExam({ params, searchParams }) {
  const { lang, t } = await getT();
  const { sb } = await requireTeacher();
  const { id } = await params;
  const sp = await searchParams;
  const { data: e } = await sb.from('exams').select('*, subjects(name, universities(name, kind))').eq('id', id).maybeSingle();
  if (!e) notFound();
  const [{ data: qs }, { data: keys }, { count: started }, { data: lessons }] = await Promise.all([
    sb.from('exam_questions').select('*').eq('exam_id', id).order('position').order('id'),
    sb.from('exam_keys').select('question_id, correct, exam_questions!inner(exam_id)').eq('exam_questions.exam_id', id),
    sb.from('exam_attempts').select('id', { count: 'exact', head: true }).eq('exam_id', id),
    sb.from('lessons').select('id, title, position').eq('subject_id', e.subject_id).order('position'),
  ]);
  const key = Object.fromEntries((keys || []).map((k) => [k.question_id, k.correct]));
  const qids = (qs || []).map((q) => q.id);
  const { data: exps } = qids.length ? await sb.from('exam_explanations').select('question_id, body, image_path').in('question_id', qids) : { data: [] };
  const exp = Object.fromEntries((exps || []).map((x) => [x.question_id, x]));
  const urls = await signMany('exam-media', [...(qs || []).map((q) => q.image_path), ...(exps || []).map((x) => x.image_path)]);
  const total = (qs || []).reduce((a, q) => a + Number(q.points), 0);
  const st = examState(e);
  const uni = trackName(e.subjects?.universities, t);
  return (
    <div className="band"><div className="wrap">
      <p><Link href="/staff/exams">{t('‹ All exams', '‹ كل الاختبارات')}</Link></p>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h2 style={{ margin: 0 }}>{e.title}</h2>
          <span className="mut">{e.subjects?.name} · {uni} · {(qs || []).length} {t('questions', 'أسئلة')} · {total} {t('marks', 'درجة')}</span>
        </div>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`tag ${st.c}`}>{st.t}</span>
          <Link className="btn sm dark" href={`/staff/exams/${id}/results`}>{t('Results', 'النتائج')}</Link>
        </span>
      </div>
      {sp?.ok === 'new' && <p className="okmsg">{t('Exam created. Add the questions, then set the times and open it to students.', 'تم إنشاء الاختبار. أضف الأسئلة، ثم حدد المواعيد وافتحه للطلاب.')}</p>}
      {started > 0 && <p className="panel small" style={{ marginTop: 12 }}>{t(`${started} student(s) have already started this exam. Changing or removing questions now changes the exam for them too.`, `بدأ ${started} طالب هذا الاختبار بالفعل. تغيير الأسئلة أو حذفها الآن يغيّر الاختبار عندهم أيضًا.`)}</p>}
      <div className="two" style={{ marginTop: 16 }}>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <h3 style={{ margin: 0 }}>{t('Questions', 'الأسئلة')}</h3>
          {!qs?.length && <p className="mut">{t('No questions yet. Add the first one with the form.', 'لا توجد أسئلة بعد. أضف أول سؤال من النموذج.')}</p>}
          {(qs || []).map((q, i) => (
            <div className="qcard" key={q.id}>
              <div className="qtop">
                <span className="qnum">{t('Question', 'السؤال')} {i + 1} · {q.kind === 'mcq' ? t('Multiple choice', 'اختيار من متعدد') : t('Written answer', 'إجابة مكتوبة')} · {Number(q.points)} {Number(q.points) === 1 ? t('mark', 'درجة') : t('marks', 'درجات')}</span>
                <span style={{ display: 'flex', gap: 4 }}>
                  <form action={moveQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><input type="hidden" name="dir" value="up" /><button className="btn sm ghost" style={{ color: 'var(--ink)' }} disabled={i === 0} aria-label={t('Move up', 'تحريك لأعلى')}>↑</button></form>
                  <form action={moveQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><input type="hidden" name="dir" value="down" /><button className="btn sm ghost" style={{ color: 'var(--ink)' }} disabled={i === qs.length - 1} aria-label={t('Move down', 'تحريك لأسفل')}>↓</button></form>
                  <form action={deleteQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><ConfirmButton msg={t('Remove this question?', 'إزالة هذا السؤال؟')}>{t('Remove', 'إزالة')}</ConfirmButton></form>
                </span>
              </div>
              <QuestionText text={q.body} />
              {q.image_path && urls[q.image_path] && <img className="qimg" src={urls[q.image_path]} alt={t('Question picture', 'صورة السؤال')} />}
              {q.kind === 'mcq' && (
                <div className="choices">
                  {(Array.isArray(q.choices) ? q.choices : []).map((c, n) => <div key={n} className={`choice ${key[q.id] === n ? 'right' : ''}`}>{String.fromCharCode(65 + n)}. {c}{key[q.id] === n && <b className="small" style={{ marginInlineStart: 'auto', color: 'var(--ok)' }}>{t('Right answer', 'الإجابة الصحيحة')}</b>}</div>)}
                </div>
              )}
              <ExplainForm examId={id} questionId={q.id} body={exp[q.id]?.body || ''} imagePath={exp[q.id]?.image_path || ''} imageUrl={exp[q.id]?.image_path ? urls[exp[q.id].image_path] || '' : ''} />
            </div>
          ))}
          <AddQuestion examId={id} />
        </div>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <ExamSettings e={{ ...e, opens_local: isoToCairo(e.opens_at), closes_local: isoToCairo(e.closes_at) }} lessons={lessons || []} />
          <form action={deleteExam} className="panel">
            <input type="hidden" name="id" value={id} />
            <p className="small mut" style={{ marginTop: 0 }}>{t('Deleting the exam also deletes every student answer and grade in it.', 'حذف الاختبار يحذف أيضًا كل إجابات الطلاب ودرجاتهم فيه.')}</p>
            <ConfirmButton msg={t('Delete this exam and all its answers and grades?', 'حذف هذا الاختبار وكل إجاباته ودرجاته؟')}>{t('Delete exam', 'حذف الاختبار')}</ConfirmButton>
          </form>
        </div>
      </div>
    </div></div>
  );
}
