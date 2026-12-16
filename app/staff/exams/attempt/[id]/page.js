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
import { getT } from '@/lib/lang';
import { signMany } from '@/lib/media';

export const dynamic = 'force-dynamic';

export default async function GradeAttempt({ params }) {
  const { lang, t } = await getT();
  const { sb, profile } = await requireGrader();
  const teacher = isTeacher(profile), looker = profile.role === 'manager';
  const { id } = await params;
  const { data: a } = await sb.from('exam_attempts')
    .select('*, exams(id, title, subjects(name)), student:profiles!exam_attempts_student_id_fkey(full_name, email, student_code)')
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
  const codeOnly = profile.role === 'assistant';
  const who = codeOnly ? `${t('Student', 'الطالب')} ${a.student?.student_code || ''}`.trim() : a.student?.full_name || t('Student', 'الطالب');
  const ansFiles = (res || []).flatMap((x) => (Array.isArray(x.files) ? x.files : []));
  const [qUrls, fUrls] = await Promise.all([
    signMany('exam-media', (qs || []).map((q) => q.image_path)),
    signMany('exam-answers', ansFiles),
  ]);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <p><Link href={`/staff/exams/${a.exam_id}/results`}>{t('‹ All results', '‹ كل النتائج')}</Link></p>
      <h2 style={{ marginBottom: 4 }}>{who}</h2>
      <p className="mut">{a.exams?.title} · {a.exams?.subjects?.name} · {a.submitted_at ? t('handed in ', 'سُلّم ') + cairo(a.submitted_at, lang) : t('still answering', 'ما زال يجيب')}{a.late ? t(' · late', ' · متأخر') : ''}</p>
      {a.status === 'in_progress' ? <p className="panel">{t('This student has not handed in yet.', 'لم يسلّم هذا الطالب بعد.')}</p> : (
        <p><span className="score">{a.status === 'graded' ? fmtScore(a.total) : fmtScore(a.auto_score)}</span> <span className="mut">/ {fmtScore(a.max_score)}{a.status === 'graded' ? '' : t(' so far (multiple choice only)', ' حتى الآن (الاختيار من متعدد فقط)')}</span></p>
      )}
      <div style={{ display: 'grid', gap: 12 }}>
        {(qs || []).filter((q) => q.kind === 'mcq').map((q) => {
          const x = r[q.id];
          return (
            <div className="qcard" key={q.id}>
              <span className="qnum">{t('Question', 'سؤال')} {(qs || []).indexOf(q) + 1} · {x?.correct ? `${fmtScore(q.points)} / ${fmtScore(q.points)}` : `0 / ${fmtScore(q.points)}`}</span>
              <QuestionText text={q.body} />
              {q.image_path && qUrls[q.image_path] && <img className="qimg" src={qUrls[q.image_path]} alt="" />}
              <div className="choices">
                {(Array.isArray(q.choices) ? q.choices : []).map((c, n) => (
                  <div key={n} className={`choice ${key[q.id] === n ? 'right' : x?.choice === n ? 'wrong' : ''}`}>{String.fromCharCode(65 + n)}. {c}{x?.choice === n && <b className="small" style={{ marginInlineStart: 'auto' }}>{t('Student’s answer', 'إجابة الطالب')}</b>}</div>
                ))}
              </div>
              {x && x.choice === null && <span className="small mut">{t('No answer.', 'لا توجد إجابة.')}</span>}
            </div>
          );
        })}
      </div>
      {looker && essays.map((q) => (
        <div className="qcard" key={q.id} style={{ marginTop: 12 }}>
          <span className="qnum">{t('Question', 'سؤال')} {(qs || []).indexOf(q) + 1} · {t('written answer', 'إجابة مكتوبة')}</span>
          <QuestionText text={q.body} />
          <div className="answer">{r[q.id]?.answer || <span className="mut">{t('No answer written.', 'لم تُكتب إجابة.')}</span>}</div>
          <FileThumbs files={r[q.id]?.files} urls={fUrls} t={t} />
        </div>
      ))}
      {looker && <p className="small mut">{t('You can look at the answers; grading is done by the teacher or the scientific team.', 'يمكنك الاطلاع على الإجابات، والتصحيح يقوم به المدرس أو التيم العلمي.')}</p>}
      {a.status !== 'in_progress' && !looker && (
        <GradeForm attemptId={id} feedback={a.feedback || ''} graded={a.status === 'graded'}
          essays={essays.map((q) => ({ id: q.id, n: (qs || []).indexOf(q) + 1, body: q.body, img: q.image_path ? qUrls[q.image_path] || '' : '', max: Number(q.points), answer: r[q.id]?.answer || '', points: r[q.id]?.points ?? '', fb: r[q.id]?.feedback || '',
            files: (Array.isArray(r[q.id]?.files) ? r[q.id].files : []).filter((p) => fUrls[p]).map((p) => ({ url: fUrls[p], pdf: p.endsWith('.pdf') })) }))} />
      )}
      {teacher && <form action={resetAttempt} className="panel" style={{ marginTop: 16 }}>
        <input type="hidden" name="id" value={id} /><input type="hidden" name="exam_id" value={a.exam_id} />
        <p className="small mut" style={{ marginTop: 0 }}>{t('Reset lets this student take the exam again from the start. Their answers and grade are deleted.', 'إعادة التعيين تسمح لهذا الطالب بدخول الاختبار من البداية، وتُحذف إجاباته ودرجته.')}</p>
        <ConfirmButton msg={t('Delete this student\'s answers and let them take the exam again?', 'حذف إجابات هذا الطالب والسماح له بإعادة الاختبار؟')}>{t('Reset for a retake', 'إعادة التعيين لإعادة الاختبار')}</ConfirmButton>
      </form>}
    </div></div>
  );
}

function FileThumbs({ files, urls, t }) {
  const list = (Array.isArray(files) ? files : []).filter((p) => urls[p]);
  if (!list.length) return null;
  return (
    <div className="thumbs">
      {list.map((p, n) => (
        <a key={p} className="thumb" href={urls[p]} target="_blank" rel="noreferrer">
          {p.endsWith('.pdf') ? <span className="pdfbox">PDF</span> : <img src={urls[p]} alt="" />}
          <small>{t(`File ${n + 1}`, `ملف ${n + 1}`)}</small>
        </a>
      ))}
    </div>
  );
}
