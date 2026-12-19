import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { KIND_LABEL, PLACE_LABEL, LAB_LABEL, mmss } from '@/lib/fun';
import { deleteActivity, setActivityLive, setLessonFun, importLessonQuestions } from '@/app/actions/fun';
import ActForm from '@/components/ActForm';
import BankField from '@/components/BankField';
import ConfirmButton from '@/components/Confirm';
import FunPlay from '@/components/fun/FunPlay';
import ActivityForm, { AiDraft } from './ActivityForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Lesson activities' };

// The teacher's activities for one lesson: questions, English games and labs, before / inside / after the video.
export default async function LessonFun({ params, searchParams }) {
  const { t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const defPlace = ['before', 'during', 'after'].includes(sp?.place) ? sp.place : 'after';
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb } = await requireTeacher();
  const { data: lesson } = await sb.from('lessons').select('id, title, subject_id, fun_on, subjects(name, universities(kind, fun_off))').eq('id', id).maybeSingle();
  if (!lesson || !(await canManage(sb, lesson.subject_id))) notFound();
  const [{ data: rows }, { data: pub }, { data: tries }] = await Promise.all([
    sb.from('fun_activities').select('id, kind, place, at_sec, title, data, points, live, source, position, created_at').eq('lesson_id', id)
      .order('place').order('at_sec', { nullsFirst: true }).order('position').order('created_at'),
    sb.rpc('my_lesson_fun', { p_lesson: id }),
    sb.rpc('fun_lesson_stats', { p_lesson: id }),
  ]);
  const order = { before: 0, during: 1, after: 2 };
  const list = [...(rows || [])].sort((a, b) => (order[a.place] ?? 2) - (order[b.place] ?? 2) || (a.at_sec ?? 0) - (b.at_sec ?? 0) || a.position - b.position);
  const pubOf = Object.fromEntries((Array.isArray(pub) ? pub : []).map((x) => [x.id, x]));
  const statOf = Object.fromEntries((Array.isArray(tries) ? tries : []).map((x) => [x.activity_id, x]));
  const school = ['school', 'prep'].includes(lesson.subjects?.universities?.kind);
  const trackOff = !!lesson.subjects?.universities?.fun_off;
  const ai = !!process.env.GEMINI_API_KEY;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <Link className="back" href={`/staff/lesson/${id}`} style={{ color: 'var(--mut)' }}>‹ {lesson.title}</Link>
      <h2>{t('Fun activities', 'الأنشطة الممتعة')}: {lesson.title}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Students answer in the lesson page and win streaks for a right first answer. The streaks belong to your course: students spend them on the prizes you set in Fun learning.', 'يجيب الطلاب في صفحة الدرس ويكسبون نقاطًا للإجابة الصحيحة من أول مرة. الاستريكات تخص كورسك، ويستخدمها الطلاب في الجوائز التي تحددها في صفحة التعلم الممتع.')}</p>
      {trackOff && <p className="panel err">{t('The admin has switched fun learning off for this track, so students do not see these activities now.', 'أوقف المدير التعلم الممتع لهذا المسار، لذلك لا يرى الطلاب هذه الأنشطة حاليًا.')}</p>}
      <div className="panel" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <span><b>{t('Activities in this lesson', 'الأنشطة في هذا الدرس')}</b> <span className={`tag ${lesson.fun_on ? 'ok' : 'bad'}`}>{lesson.fun_on ? t('On', 'مفعلة') : t('Off', 'متوقفة')}</span></span>
        <form action={setLessonFun}>
          <input type="hidden" name="lesson_id" value={id} /><input type="hidden" name="on" value={lesson.fun_on ? '0' : '1'} />
          <button className="btn sm ghost">{lesson.fun_on ? t('Switch off for this lesson', 'إيقاف لهذا الدرس') : t('Switch on', 'تشغيل')}</button>
        </form>
      </div>

      <h3>{t('Activities', 'الأنشطة')} <span className="mut small">({list.length})</span></h3>
      {!list.length && <p className="panel mut">{t('No activities yet. Add the first one below.', 'لا توجد أنشطة بعد. أضف أول نشاط بالأسفل.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {list.map((a) => {
          const s = statOf[a.id];
          return (
            <div className="panel" key={a.id} style={{ opacity: a.live ? 1 : 0.8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>
                  <span className="tag">{t(...(KIND_LABEL[a.kind] || ['Activity', 'نشاط']))}</span>{' '}
                  <span className="tag or">{t(...(PLACE_LABEL[a.place] || PLACE_LABEL.after))}{a.place === 'during' ? ` · ${mmss(a.at_sec)}` : ''}</span>{' '}
                  {a.kind === 'quiz' && a.place === 'during' && <span className="tag">{t(`${1 + (Array.isArray(a.data?.more) ? a.data.more.length : 0)} question(s)`, `${1 + (Array.isArray(a.data?.more) ? a.data.more.length : 0)} سؤال`)}</span>}{' '}
                  {!a.live && <span className="tag bad">{a.source === 'ai' ? t('AI draft · hidden', 'مسودة الذكاء الاصطناعي · مخفية') : t('Hidden', 'مخفي')}</span>}{' '}
                  <b dir="auto">{a.title || a.data?.q || a.data?.sentence || a.data?.word || (a.kind === 'lab' ? t(...(LAB_LABEL[a.data?.lab] || LAB_LABEL.control)) : '')}</b>
                  {' '}<span className="small mut">⭐ {a.points}{s ? ` · ${s.answered} ${t('answered', 'أجاب')} · ${s.correct_n} ${t('right', 'صحيح')}` : ''}</span>
                </span>
                <span style={{ display: 'flex', gap: 6 }}>
                  <form action={setActivityLive}><input type="hidden" name="lesson_id" value={id} /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="live" value={a.live ? '0' : '1'} />
                    <button className={`btn sm ${a.live ? 'ghost' : ''}`}>{a.live ? t('Hide', 'إخفاء') : t('Show', 'إظهار')}</button></form>
                  <form action={deleteActivity}><input type="hidden" name="lesson_id" value={id} /><input type="hidden" name="id" value={a.id} /><ConfirmButton /></form>
                </span>
              </div>
              <details style={{ marginTop: 6 }}><summary className="small">{t('Try it as a student', 'جرّبه كطالب')}</summary>{pubOf[a.id] ? <FunPlay a={pubOf[a.id]} preview /> : null}</details>
              <details><summary className="small">{t('Edit', 'تعديل')}</summary><ActivityForm lessonId={id} a={a} school={school} /></details>
            </div>
          );
        })}
      </div>

      <div className="panel" id="add" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>{defPlace === 'during' ? t('Add a question inside the video', 'إضافة سؤال أثناء الفيديو') : t('Add an activity', 'إضافة نشاط')}</h3>
        {defPlace === 'during' && <p className="small mut" style={{ marginTop: 0 }}>{t('Write the minute and second where the video should stop. On YouTube lesson videos the video pauses there and the question appears on it, with a mark on the video bar; with other videos the question shows under the video.', 'اكتب الدقيقة والثانية التي يتوقف عندها الفيديو. في فيديوهات الشرح على يوتيوب يتوقف الفيديو عندها ويظهر السؤال فوقه مع علامة على شريط الفيديو، ومع الفيديوهات الأخرى يظهر السؤال تحت الفيديو.')}</p>}
        <ActivityForm lessonId={id} school={school} defPlace={defPlace} />
      </div>
      <details className="panel" id="bulk" style={{ marginTop: 18 }}>
        <summary><b>{t('Add many questions at once (paste or file)', 'إضافة بنك أسئلة مرة واحدة (لصق أو ملف)')}</b></summary>
        <div className="qformat small">
          <p style={{ margin: '6px 0 4px' }}><b>{t('Steps', 'الخطوات')}</b></p>
          <ol style={{ margin: 0, paddingInlineStart: 18 }}>
            <li>{t('Write each question in a block: the question on the first line, then one choice per line, with * before the right choice. Leave an empty line between questions.', 'اكتب كل سؤال في مجموعة أسطر: السؤال في أول سطر، وبعده كل اختيار في سطر، وحط * قبل الإجابة الصحيحة. سيب سطر فاضي بين كل سؤال والتاني.')}</li>
            <li>{t('To stop the video at a time, add a line "at: 05:30" (minute:second) to the question. Up to 3 questions with the same time make one stop: a different question for each try.', 'علشان الفيديو يقف عند وقت معين، زوّد سطر «عند: 05:30» (دقيقة:ثانية) في السؤال. لحد 3 أسئلة بنفس الوقت بيبقوا نقطة توقف واحدة، وكل محاولة بسؤال مختلف.')}</li>
            <li>{t('A question with no time goes after the video.', 'السؤال اللي من غير وقت بيظهر بعد الفيديو.')}</li>
            <li>{t('Or use Excel: fill the sample file, then "Save as" CSV UTF-8 and choose it below. Columns: question, right answer, wrong 1-4, explanation, seconds, picture, stop time.', 'أو استخدم إكسل: املأ الملف النموذجي، واحفظه «Save as» بصيغة CSV UTF-8، واختاره تحت. الأعمدة: السؤال، الإجابة الصحيحة، خطأ 1 لـ 4، الشرح، الثواني، الصورة، وقت التوقف.')} <a href="/samples/lesson-questions-sample.csv" download>{t('Download the sample file', 'تحميل الملف النموذجي')}</a></li>
            <li>{t('Check the preview, then press «Add the questions».', 'راجع المعاينة، وبعدين اضغط «إضافة الأسئلة».')}</li>
          </ol>
          <pre dir="auto">{t('at: 02:30\nWhat is the unit of force?\n- Joule\n* Newton\n- Watt\n\nat: 02:30\nForce = mass × ...?\n* acceleration\n- speed', 'عند: 02:30\nما وحدة قياس القوة؟\n- جول\n* نيوتن\n- وات\n\nعند: 02:30\nالقوة = الكتلة × ...؟\n* العجلة\n- السرعة')}</pre>
        </div>
        <ActForm action={importLessonQuestions} submit={t('Add the questions', 'إضافة الأسئلة')}>
          <input type="hidden" name="lesson_id" value={id} />
          <BankField mode="lesson" />
          <label className="f">{t('Streaks for a right first answer', 'الاستريكات للإجابة الصحيحة من أول مرة')}<input name="points" type="number" min="0" max="1000" defaultValue={10} dir="ltr" style={{ maxWidth: 140 }} /></label>
        </ActForm>
      </details>
      {ai && (
        <div className="panel" style={{ marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>{t('Questions by AI', 'أسئلة بالذكاء الاصطناعي')}</h3>
          <p className="small mut" style={{ marginTop: 0 }}>{t('AI drafts are saved hidden. Read and fix each one, then press Show.', 'تُحفظ مسودات الذكاء الاصطناعي مخفية. راجع كل سؤال وعدّله ثم اضغط «إظهار».')}</p>
          <AiDraft lessonId={id} />
        </div>
      )}
    </div></div>
  );
}
