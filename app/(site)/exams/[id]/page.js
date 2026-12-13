import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { examState, fmtScore } from '@/lib/exams';
import { cairo } from '@/lib/util';
import QuestionText from '@/components/QuestionText';
import StartExam from './StartExam';
import TakeExam from './TakeExam';
import { getT } from '@/lib/lang';
import { signMany } from '@/lib/media';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Exam' };

export default async function Exam({ params, searchParams }) {
  const { sb, user, profile } = await requireStudent();
  if (profile.role !== 'student') notFound();
  const { lang, t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const { data: e } = await sb.from('exams').select('*, subjects(name)').eq('id', id).maybeSingle();
  if (!e) notFound();
  const { data: a } = await sb.from('exam_attempts').select('*').eq('exam_id', id).eq('student_id', user.id).maybeSingle();
  const st = examState(e, Date.now(), lang);
  const head = (
    <>
      <p><Link href="/exams">{t('‹ All exams', '‹ كل الاختبارات')}</Link></p>
      <h1 style={{ marginBottom: 4 }}>{e.title}</h1>
      <p className="mut">{e.subjects?.name}{e.duration_min ? ` · ${e.duration_min} ${t('minutes', 'دقيقة')}` : ''}{e.closes_at ? ` · ${t('closes', 'يغلق')} ${cairo(e.closes_at, lang)}` : ''}</p>
    </>
  );

  // not started yet
  if (!a) {
    return (
      <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
        {head}
        {e.instructions && <div className="fb" style={{ marginBottom: 16 }}>{e.instructions}</div>}
        {st.open ? <StartExam lang={lang} examId={id} minutes={e.duration_min} /> : <p className="panel">{st.soon ? t(`This exam opens ${cairo(e.opens_at)}.`, `يبدأ هذا الاختبار ${cairo(e.opens_at, lang)}.`) : t('This exam has closed.', 'انتهى موعد هذا الاختبار.')}</p>}
      </div></div>
    );
  }

  const { data: qs } = await sb.from('exam_questions').select('id, position, kind, body, choices, points, image_path').eq('exam_id', id).order('position').order('id');
  const qUrls = await signMany('exam-media', (qs || []).map((q) => q.image_path), 4 * 3600);

  // answering now
  if (a.status === 'in_progress') {
    const ended = a.deadline && new Date(a.deadline).getTime() + 2 * 60e3 < Date.now();
    return (
      <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
        {head}
        {e.instructions && <div className="fb" style={{ marginBottom: 16 }}>{e.instructions}</div>}
        <TakeExam lang={lang} examId={id} attemptId={a.id} studentId={user.id} deadline={a.deadline} guard={e.anti_cheat} ended={!!ended}
          questions={(qs || []).map((q) => ({ id: q.id, kind: q.kind, body: q.body, choices: q.choices, points: Number(q.points), img: q.image_path ? qUrls[q.image_path] || '' : '' }))} />
      </div></div>
    );
  }

  // handed in: own answers, grade and comments; right answers when the exam allows it
  const [{ data: res }, { data: keys }] = await Promise.all([
    sb.from('exam_responses').select('*').eq('attempt_id', a.id),
    sb.from('exam_keys').select('question_id, correct, exam_questions!inner(exam_id)').eq('exam_questions.exam_id', id),
  ]);
  const r = Object.fromEntries((res || []).map((x) => [x.question_id, x]));
  const qids = (qs || []).map((q) => q.id);
  const { data: exps } = qids.length ? await sb.from('exam_explanations').select('question_id, body, image_path').in('question_id', qids) : { data: [] };
  const exp = Object.fromEntries((exps || []).map((x) => [x.question_id, x]));
  const myFiles = (res || []).flatMap((x) => (Array.isArray(x.files) ? x.files : []));
  const [expUrls, fileUrls] = await Promise.all([
    signMany('exam-media', (exps || []).map((x) => x.image_path)),
    signMany('exam-answers', myFiles.filter((p) => p.startsWith(`${user.id}/${a.id}/`))),
  ]);
  const key = Object.fromEntries((keys || []).map((k) => [k.question_id, k.correct]));
  const showKey = (keys || []).length > 0;
  const graded = a.status === 'graded';
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      {head}
      {sp?.done && <p className="okmsg">{t('Your answers were handed in.', 'تم تسليم إجاباتك.')}</p>}
      <div className="panel" style={{ marginBottom: 16 }}>
        {graded ? (
          <p style={{ margin: 0 }}><span className="score">{fmtScore(a.total)}</span> <span className="mut">/ {fmtScore(a.max_score)}</span></p>
        ) : (
          <p style={{ margin: 0 }}>{t('Waiting for the team to mark your written answers. Multiple choice so far:', 'بانتظار تصحيح الفريق لإجاباتك المقالية. درجة الاختيار من متعدد حتى الآن:')} <b>{fmtScore(a.auto_score)}</b></p>
        )}
        {a.late && <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Handed in after the time ended.', 'تم التسليم بعد انتهاء الوقت.')}</p>}
        {graded && a.feedback && <div className="fb" style={{ marginTop: 12 }}>{a.feedback}</div>}
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        {(qs || []).map((q, i) => {
          const x = r[q.id];
          return (
            <div className="qcard" key={q.id}>
              <span className="qnum">{t('Question', 'سؤال')} {i + 1}{(q.kind === 'mcq' ? showKey : x?.points !== null && x?.points !== undefined) ? ` · ${fmtScore(x?.points ?? 0)} / ${fmtScore(q.points)}` : ` · ${t('out of', 'من')} ${fmtScore(q.points)}`}</span>
              <QuestionText text={q.body} />
              {q.image_path && qUrls[q.image_path] && <img className="qimg" src={qUrls[q.image_path]} alt={t('Question picture', 'صورة السؤال')} />}
              {q.kind === 'mcq' ? (
                <div className="choices">
                  {(Array.isArray(q.choices) ? q.choices : []).map((c, n) => {
                    const cls = !showKey ? '' : key[q.id] === n ? 'right' : x?.choice === n ? 'wrong' : '';
                    return <div key={n} className={`choice ${cls}`}>{String.fromCharCode(65 + n)}. {c}{x?.choice === n && <b className="small" style={{ marginInlineStart: 'auto' }}>{t('Your answer', 'إجابتك')}</b>}</div>;
                  })}
                </div>
              ) : (
                <>
                  <div className="answer">{x?.answer || (!x?.files?.length && <span className="mut">{t('No answer written.', 'لم تُكتب إجابة.')}</span>)}</div>
                  {Array.isArray(x?.files) && x.files.length > 0 && (
                    <div className="thumbs">
                      {x.files.map((p, n) => fileUrls[p] && (p.endsWith('.pdf')
                        ? <a key={p} className="thumb" href={fileUrls[p]} target="_blank" rel="noreferrer"><span className="pdfbox">PDF</span><small>{t(`File ${n + 1}`, `ملف ${n + 1}`)}</small></a>
                        : <a key={p} className="thumb" href={fileUrls[p]} target="_blank" rel="noreferrer"><img src={fileUrls[p]} alt={t(`Your photo ${n + 1}`, `صورتك ${n + 1}`)} /></a>))}
                    </div>
                  )}
                  {x?.feedback && <div className="fb">{x.feedback}</div>}
                </>
              )}
              {exp[q.id] && (exp[q.id].body || exp[q.id].image_path) && (
                <div className="modelans">
                  <b>{t('Model answer', 'الإجابة النموذجية')}</b>
                  {exp[q.id].body && <QuestionText text={exp[q.id].body} />}
                  {exp[q.id].image_path && expUrls[exp[q.id].image_path] && <img className="qimg" src={expUrls[exp[q.id].image_path]} alt={t('Model answer picture', 'صورة الإجابة النموذجية')} />}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!showKey && e.show_answers && e.closes_at && <p className="small mut" style={{ marginTop: 12 }}>{t('The right answers appear here after the exam closes', 'تظهر الإجابات الصحيحة هنا بعد انتهاء الاختبار')} ({cairo(e.closes_at, lang)}).</p>}
    </div></div>
  );
}
