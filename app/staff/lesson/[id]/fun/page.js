import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { KIND_LABEL, PLACE_LABEL, LAB_LABEL, mmss } from '@/lib/fun';
import { deleteActivity, setActivityLive, setLessonFun } from '@/app/actions/fun';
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
    sb.from('fun_activities').select('id, kind, place, at_sec, title, data, streaks, live, source, position, created_at').eq('lesson_id', id)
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
