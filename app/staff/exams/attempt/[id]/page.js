import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireGrader } from '@/lib/auth';
import { isTeacher } from '@/lib/roles';
import { cairo } from '@/lib/util';
import { fmtScore } from '@/lib/exams';
import { resetAttempt } from '@/app/actions/exams';
import ConfirmButton from '@/components/Confirm';
import QuestionText from '@/components/QuestionText';
import GradeForm from './GradeForm';

export const dynamic = 'force-dynamic';

export default async function GradeAttempt({ params }) {
  const { sb, profile } = await requireGrader();
  const teacher = isTeacher(profile), looker = profile.role === 'manager';
  const { id } = await params;
  const { data: a } = await sb.from('exam_attempts')
    .select('*, exams(id, title, subjects(name)), student:profiles!exam_attempts_student_id_fkey(full_name, email)')
    .eq('id', id).maybeSingle();
  if (!a) notFound();
  const [{ data: qs }, { data: res }, { data: keys }] = await Promise.all([
    sb.from('exam_questions').select('*').eq('exam_id', a.exam_id).order('position').order('id'),
    sb.from('exam_responses').select('*').eq('attempt_id', id),
    sb.from('exam_keys').select('question_id, correct, exam_questions!inner(exam_id)').eq('exam_questions.exam_id', a.exam_id),
  ]);
  const r = Object.fromEntries((res || []).map((x) => [x.question_id, x]));
  const key = Object.fromEntries((keys || []).map((k) => [k.question_id, k.correct]));
  const essays = (qs || []).filter((q) => q.kind === 'essay');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <p><Link href={`/staff/exams/${a.exam_id}/results`}>‹ All results</Link></p>
      <h2 style={{ marginBottom: 4 }}>{a.student?.full_name || 'Student'}</h2>
      <p className="mut">{a.exams?.title} · {a.exams?.subjects?.name} · {a.submitted_at ? 'handed in ' + cairo(a.submitted_at) : 'still answering'}{a.late ? ' · late' : ''}</p>
      {a.status === 'in_progress' ? <p className="panel">This student has not handed in yet.</p> : (
        <p><span className="score">{a.status === 'graded' ? fmtScore(a.total) : fmtScore(a.auto_score)}</span> <span className="mut">/ {fmtScore(a.max_score)}{a.status === 'graded' ? '' : ' so far (multiple choice only)'}</span></p>
      )}
      <div style={{ display: 'grid', gap: 12 }}>
        {(qs || []).filter((q) => q.kind === 'mcq').map((q) => {
          const x = r[q.id];
          return (
            <div className="qcard" key={q.id}>
              <span className="qnum">Question {(qs || []).indexOf(q) + 1} · {x?.correct ? `${fmtScore(q.points)} / ${fmtScore(q.points)}` : `0 / ${fmtScore(q.points)}`}</span>
              <QuestionText text={q.body} />
              <div className="choices">
                {(q.choices || []).map((c, n) => (
                  <div key={n} className={`choice ${key[q.id] === n ? 'right' : x?.choice === n ? 'wrong' : ''}`}>{String.fromCharCode(65 + n)}. {c}{x?.choice === n && <b className="small" style={{ marginInlineStart: 'auto' }}>Student&apos;s answer</b>}</div>
                ))}
              </div>
              {x && x.choice === null && <span className="small mut">No answer.</span>}
            </div>
          );
        })}
      </div>
      {looker && <p className="small mut">You can look at the answers; grading is done by the teacher or an assistant.</p>}
      {a.status !== 'in_progress' && !looker && (
        <GradeForm attemptId={id} feedback={a.feedback || ''} graded={a.status === 'graded'}
          essays={essays.map((q) => ({ id: q.id, n: (qs || []).indexOf(q) + 1, body: q.body, max: Number(q.points), answer: r[q.id]?.answer || '', points: r[q.id]?.points ?? '', fb: r[q.id]?.feedback || '' }))} />
      )}
      {teacher && <form action={resetAttempt} className="panel" style={{ marginTop: 16 }}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="exam_id" value={a.exam_id} />
        <p className="small mut" style={{ marginTop: 0 }}>Reset lets this student take the exam again from the start. Their answers and grade are deleted.</p>
        <ConfirmButton msg="Delete this student's answers and let them take the exam again?">Reset for a retake</ConfirmButton>
      </form>}
    </div></div>
  );
}
