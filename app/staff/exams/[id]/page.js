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

export const dynamic = 'force-dynamic';

export default async function EditExam({ params, searchParams }) {
  const { sb } = await requireTeacher();
  const { id } = await params;
  const sp = await searchParams;
  const { data: e } = await sb.from('exams').select('*, subjects(name, universities(name, kind))').eq('id', id).maybeSingle();
  if (!e) notFound();
  const [{ data: qs }, { data: keys }, { count: started }] = await Promise.all([
    sb.from('exam_questions').select('*').eq('exam_id', id).order('position').order('id'),
    sb.from('exam_keys').select('question_id, correct, exam_questions!inner(exam_id)').eq('exam_questions.exam_id', id),
    sb.from('exam_attempts').select('id', { count: 'exact', head: true }).eq('exam_id', id),
  ]);
  const key = Object.fromEntries((keys || []).map((k) => [k.question_id, k.correct]));
  const total = (qs || []).reduce((a, q) => a + Number(q.points), 0);
  const st = examState(e);
  const uni = e.subjects?.universities?.kind === 'school' ? 'Thanaweya Amma' : e.subjects?.universities?.name;
  return (
    <div className="band"><div className="wrap">
      <p><Link href="/staff/exams">‹ All exams</Link></p>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <h2 style={{ margin: 0 }}>{e.title}</h2>
          <span className="mut">{e.subjects?.name} · {uni} · {(qs || []).length} questions · {total} marks</span>
        </div>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className={`tag ${st.c}`}>{st.t}</span>
          <Link className="btn sm dark" href={`/staff/exams/${id}/results`}>Results</Link>
        </span>
      </div>
      {sp?.ok === 'new' && <p className="okmsg">Exam created. Add the questions, then set the times and open it to students.</p>}
      {started > 0 && <p className="panel small" style={{ marginTop: 12 }}>{started} student(s) have already started this exam. Changing or removing questions now changes the exam for them too.</p>}
      <div className="two" style={{ marginTop: 16 }}>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <h3 style={{ margin: 0 }}>Questions</h3>
          {!qs?.length && <p className="mut">No questions yet. Add the first one with the form.</p>}
          {(qs || []).map((q, i) => (
            <div className="qcard" key={q.id}>
              <div className="qtop">
                <span className="qnum">Question {i + 1} · {q.kind === 'mcq' ? 'Multiple choice' : 'Written answer'} · {Number(q.points)} {Number(q.points) === 1 ? 'mark' : 'marks'}</span>
                <span style={{ display: 'flex', gap: 4 }}>
                  <form action={moveQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><input type="hidden" name="dir" value="up" /><button className="btn sm ghost" style={{ color: 'var(--ink)' }} disabled={i === 0} aria-label="Move up">↑</button></form>
                  <form action={moveQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><input type="hidden" name="dir" value="down" /><button className="btn sm ghost" style={{ color: 'var(--ink)' }} disabled={i === qs.length - 1} aria-label="Move down">↓</button></form>
                  <form action={deleteQuestion}><input type="hidden" name="exam_id" value={id} /><input type="hidden" name="id" value={q.id} /><ConfirmButton msg="Remove this question?">Remove</ConfirmButton></form>
                </span>
              </div>
              <QuestionText text={q.body} />
              {q.kind === 'mcq' && (
                <div className="choices">
                  {(q.choices || []).map((c, n) => <div key={n} className={`choice ${key[q.id] === n ? 'right' : ''}`}>{String.fromCharCode(65 + n)}. {c}{key[q.id] === n && <b className="small" style={{ marginInlineStart: 'auto', color: 'var(--ok)' }}>Right answer</b>}</div>)}
                </div>
              )}
            </div>
          ))}
          <AddQuestion examId={id} />
        </div>
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <ExamSettings e={{ ...e, opens_local: isoToCairo(e.opens_at), closes_local: isoToCairo(e.closes_at) }} />
          <form action={deleteExam} className="panel">
            <input type="hidden" name="id" value={id} />
            <p className="small mut" style={{ marginTop: 0 }}>Deleting the exam also deletes every student answer and grade in it.</p>
            <ConfirmButton msg="Delete this exam and all its answers and grades?">Delete exam</ConfirmButton>
          </form>
        </div>
      </div>
    </div></div>
  );
}
