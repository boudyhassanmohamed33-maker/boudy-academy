import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';
import { getT } from '@/lib/lang';
import { kindName } from '@/lib/util';
import { ITEM_KIND } from '@/lib/contentKinds';
import { setAskSubmit } from '@/app/actions/submissions';
import ItemsManager from '@/components/ItemsManager';
import ActForm from '@/components/ActForm';
import DateTimePick from '@/components/DateTimePick';
import { isoToCairo } from '@/lib/cairoTime';
import { saveWatchRules } from '@/app/actions/lessonRules';

export default async function EditLesson({ params, searchParams }) {
  const sp = await searchParams;
  const { lang, t } = await getT();
  const { id } = await params;
  const { sb, profile } = await requireTeacher();
  // round 32: only the admin uploads files or videos to the site; teachers add YouTube / Google Drive links
  const upload = profile.role === 'admin';
  const { data: lesson } = await sb.from('lessons').select('*, subjects(id, name, color, teacher_id, universities(name, kind))').eq('id', id).single();
  if (!lesson || !(await canManage(sb, lesson.subject_id))) notFound();
  const [{ data: links }, { data: items }, { data: revs }, { data: exams }, { count: newSubs }, { count: allSubs }, { count: funN }] = await Promise.all([
    sb.from('lesson_videos').select('video_url, solution_url, pdf_url, solution_pdf_url').eq('lesson_id', id).maybeSingle(),
    sb.from('content_items').select('id, kind, title, file_path, position, content_item_links(url)').eq('lesson_id', id).order('position').order('created_at'),
    sb.from('reviews').select('id, kind, title').eq('lesson_id', id).order('position'),
    sb.from('exams').select('id, title, published').eq('lesson_id', id).order('created_at'),
    sb.from('lesson_submissions').select('id', { count: 'exact', head: true }).eq('lesson_id', id).eq('status', 'sent'),
    sb.from('lesson_submissions').select('id', { count: 'exact', head: true }).eq('lesson_id', id),
    sb.from('fun_activities').select('id', { count: 'exact', head: true }).eq('lesson_id', id),
  ]);
  const [{ count: duringN }, { data: realRows }] = await Promise.all([
    sb.from('fun_activities').select('id', { count: 'exact', head: true }).eq('lesson_id', id).eq('place', 'during'),
    sb.from('real_apps').select('lesson_ids').eq('subject_id', lesson.subject_id).limit(300),
  ]);
  const realN = (realRows || []).filter((r) => !(r.lesson_ids || []).length || (r.lesson_ids || []).includes(id)).length;
  const list = (items || []).map((x) => ({ id: x.id, kind: x.kind, title: x.title, file_path: x.file_path, has_link: !!(x.content_item_links?.url || x.content_item_links?.[0]?.url) }));
  const school = ['school', 'prep'].includes(lesson.subjects?.universities?.kind);
  const n = (k) => list.filter((x) => x.kind === k).length;
  const Slot = ({ label, count, children }) => (
    <div className="slotrow">
      <span><b>{label}</b> <span className={`tag ${count ? 'openok' : ''}`}>{count ? `${count} ✓` : t('Empty', 'فارغ')}</span></span>
      <span className="acts">{children}</span>
    </div>
  );
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${lesson.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {lesson.subjects?.name}</Link>
      <h2>{t('Edit lesson', 'تعديل الدرس')}: {lesson.title}</h2>
      {sp?.ok === 'lesson' && <p className="okmsg">{t('Lesson saved. Add the homework, solutions, reviews and exams below.', 'تم حفظ الدرس. أضف الواجب والحلول والمراجعات والامتحانات بالأسفل.')}</p>}
      <div className="stack">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Watching rules', 'قواعد المشاهدة')}</h3>
          <p className="small mut" style={{ marginTop: 0 }}>{t('Deadline: a student who has not watched the video to the end by then gets a notification and a warning (and the parent an e-mail). After the grace hours the account goes on hold until the academy reopens it. Views: how many times each student can play the video (0 = no limit); after that they send a request.',
            'الموعد: الطالب الذي لم يُكمل مشاهدة الفيديو حتى هذا الموعد يصله إشعار وتنبيه (ويصل لولي الأمر بريد). بعد ساعات السماح يُوقف الحساب حتى تعيد الأكاديمية فتحه. المشاهدات: عدد مرات تشغيل الفيديو لكل طالب (0 = بلا حد)، وبعدها يرسل طلبًا.')}</p>
          <ActForm action={saveWatchRules}>
            <input type="hidden" name="id" value={lesson.id} />
            <div className="row2">
              <label className="f">{t('Watch by (optional)', 'آخر موعد للمشاهدة (اختياري)')}<DateTimePick name="watch_by" defaultValue={isoToCairo(lesson.watch_by)} /></label>
              <label className="f">{t('Views per student', 'عدد المشاهدات لكل طالب')}<input name="max_views" type="number" min="0" max="100" defaultValue={lesson.max_views ?? 3} style={{ maxWidth: 120 }} /></label>
            </div>
          </ActForm>
        </div>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Lesson contents', 'محتويات الدرس')}</h3>
          <Slot label={t(...ITEM_KIND.homework)} count={n('homework')}><a className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href="#add">{t('Add below', 'أضف بالأسفل')}</a></Slot>
          <Slot label={t(...ITEM_KIND.homework_solution)} count={n('homework_solution')}><a className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href="#add">{t('Add below', 'أضف بالأسفل')}</a></Slot>
          <Slot label={`${t(...ITEM_KIND.homework_video)} (${t('optional', 'اختياري')})`} count={n('homework_video')}><a className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href="#add">{t('Add below', 'أضف بالأسفل')}</a></Slot>
          <Slot label={t('Reviews', 'المراجعات')} count={revs?.length || 0}>
            {(revs || []).map((r) => <Link key={r.id} className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href={`/staff/content/review/${r.id}`}>{kindName(r.kind, lang)}: {r.title}</Link>)}
            <Link className="btn sm" href={`/staff/subjects/${lesson.subject_id}/add?type=review&lesson=${lesson.id}`}>{t('Add review', 'إضافة مراجعة')}</Link>
          </Slot>
          <Slot label={t('Exams', 'الامتحانات')} count={exams?.length || 0}>
            {(exams || []).map((e) => <Link key={e.id} className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href={`/staff/exams/${e.id}`}>{e.title}{e.published ? '' : ` (${t('draft', 'مسودة')})`}</Link>)}
            <Link className="btn sm" href={`/staff/exams?subject=${lesson.subject_id}&lesson=${lesson.id}`}>{t('Add exam', 'إضافة امتحان')}</Link>
          </Slot>
          <Slot label={school ? t('Fun activities (English games, questions)', 'الأنشطة الممتعة (ألعاب إنجليزي وأسئلة)') : t('Fun activities (questions, labs)', 'الأنشطة الممتعة (أسئلة ومعامل تفاعلية)')} count={funN || 0}>
            <Link className="btn sm" href={`/staff/lesson/${lesson.id}/fun`}>{t('Open', 'فتح')}</Link>
          </Slot>
          <Slot label={t('Questions inside the video (the video stops for them)', 'أسئلة أثناء الفيديو (الفيديو يتوقف عندها)')} count={duringN || 0}>
            <Link className="btn sm" href={`/staff/lesson/${lesson.id}/fun?place=during#add`}>{t('Add a question inside the video', 'إضافة سؤال أثناء الفيديو')}</Link>
          </Slot>
          <Slot label={`🌍 ${t('Real-life application', 'التطبيق في الحياة الواقعية')}`} count={realN}>
            {realN > 0 && <Link className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href={`/staff/subjects/${lesson.subject_id}/real?lesson=${lesson.id}`}>{t('Manage', 'إدارة')}</Link>}
            <Link className="btn sm" href={`/staff/subjects/${lesson.subject_id}/real?lesson=${lesson.id}#add`}>{t('Add', 'إضافة')}</Link>
          </Slot>
          {school && <p className="small mut" style={{ margin: '8px 0 0' }}>{t('School students open the next lesson only after taking this lesson\'s exam.', 'طلاب المدارس لا يفتحون الدرس التالي إلا بعد أداء امتحان هذا الدرس.')}</p>}
          <div className="slotrow">
            <span><b>{t('Hand-ins', 'التسليم')}</b>{' '}
              {school ? <span className="small mut">{t('Open for school students on every lesson.', 'متاح لطلاب المدارس في كل درس.')}</span>
                : <span className={`tag ${lesson.ask_submit ? 'openok' : ''}`}>{lesson.ask_submit ? t('Students asked to hand in', 'مطلوب من الطلاب التسليم') : t('Not requested', 'غير مطلوب')}</span>}</span>
            <span className="acts">
              {!school && (
                <form action={setAskSubmit}>
                  <input type="hidden" name="lesson_id" value={lesson.id} />
                  <input type="hidden" name="on" value={lesson.ask_submit ? '0' : '1'} />
                  <button className="btn sm">{lesson.ask_submit ? t('Stop asking', 'إيقاف طلب التسليم') : t('Ask students to hand in', 'اطلب التسليم من الطلاب')}</button>
                </form>
              )}
              <Link className="btn sm dark" href={`/staff/submissions?lesson=${lesson.id}${newSubs ? '' : '&show=all'}`}>{t('Hand-ins', 'التسليمات')} ({newSubs || 0}/{allSubs || 0})</Link>
            </span>
          </div>
        </div>
        <div id="add"><ItemsManager parentType="lesson" parentId={lesson.id} folder={lesson.subject_id} items={list} upload={upload} /></div>
        <details className="box" open={sp?.ok !== 'lesson'}><summary>{t('Title, main video, files, price and chapters', 'العنوان والفيديو الأساسي والملفات والسعر والفصول')}</summary>
          <LessonWizard subjects={[lesson.subjects]} lesson={lesson} links={links} bunny={upload && bunnyEnabled()} upload={upload} />
        </details>
      </div>
    </div></div>
  );
}
