import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { signMany } from '@/lib/media';
import { saveRealApp, realAppAction } from '@/app/actions/real';
import ActForm from '@/components/ActForm';
import ImagePick from '@/components/ImagePick';
import ConfirmButton from '@/components/Confirm';
import RealApps from '@/components/RealApps';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Real-life application' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Real-life application for a course: where its science is used in real life, for one lesson, several, or all of them.
export default async function RealAppsAdmin({ params, searchParams }) {
  const { t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  if (!UUID.test(id)) notFound();
  const { sb } = await requireTeacher();
  if (!(await canManage(sb, id))) notFound();
  const [{ data: s }, { data: lessons }, { data: apps0 }] = await Promise.all([
    sb.from('subjects').select('id, name').eq('id', id).maybeSingle(),
    sb.from('lessons').select('id, position, title').eq('subject_id', id).order('position').limit(500),
    sb.from('real_apps').select('*').eq('subject_id', id).order('position').order('created_at').limit(300),
  ]);
  if (!s) notFound();
  const apps = apps0 || [];
  const pics = await signMany('quest-media', apps.map((a) => a.image_path), 3600);
  const lname = Object.fromEntries((lessons || []).map((l, i) => [l.id, `${i + 1}. ${l.title}`]));
  const pre = UUID.test(sp?.lesson || '') && lname[sp.lesson] ? sp.lesson : null;
  const AppForm = ({ a }) => {
    const all = a ? !(a.lesson_ids || []).length : false;
    const picked = new Set(a ? a.lesson_ids || [] : pre ? [pre] : []);
    return (
      <ActForm action={saveRealApp} submit={a ? t('Save', 'حفظ') : t('Add', 'إضافة')}>
        <input type="hidden" name="subject_id" value={id} />{a && <input type="hidden" name="id" value={a.id} />}
        <label className="f">{t('Title', 'العنوان')}<input name="title" maxLength={160} required defaultValue={a?.title || ''} dir="auto" placeholder={t('How the ECG machine reads the heart', 'إزاي جهاز رسم القلب بيقرأ نبضات القلب')} /></label>
        <label className="f">{t('Where is it used in real life? (the explanation)', 'فين بيتستخدم في الحياة الواقعية؟ (الشرح)')}<textarea name="body" rows={5} maxLength={4000} defaultValue={a?.body || ''} dir="auto" /></label>
        <label className="f">{t('Link to a video or an article (optional)', 'رابط فيديو أو مقال (اختياري)')}<input name="link" type="url" maxLength={500} defaultValue={a?.link || ''} dir="ltr" placeholder="https://" /></label>
        <ImagePick name="image" bucket="quest-media" prefix={id} label={t('Picture', 'صورة')} initialPath={a?.image_path || ''} initialUrl={(a?.image_path && pics[a.image_path]) || ''} />
        <fieldset className="f realpick">
          <legend style={{ fontWeight: 700 }}>{t('Which lessons', 'لأي دروس')}</legend>
          <label className="chk"><input type="radio" name="scope" value="some" defaultChecked={!all} /> {t('Only the lessons I tick below', 'الدروس التي أحددها بالأسفل فقط')}</label>
          <label className="chk"><input type="radio" name="scope" value="all" defaultChecked={all} /> {t('Every lesson in the course', 'كل دروس الكورس')}</label>
          <div className="realless">
            {(lessons || []).map((l, i) => (
              <label key={l.id} className="chk"><input type="checkbox" name="lessons" value={l.id} defaultChecked={picked.has(l.id)} /> {i + 1}. <span dir="auto">{l.title}</span></label>
            ))}
            {!lessons?.length && <span className="small mut">{t('This course has no lessons yet.', 'لا توجد دروس في هذا الكورس بعد.')}</span>}
          </div>
        </fieldset>
        <label className="f">{t('Shown to students', 'ظاهر للطلاب')}<select name="live" defaultValue={a && !a.live ? 'off' : 'on'}><option value="on">{t('Yes', 'نعم')}</option><option value="off">{t('No (hidden)', 'لا (مخفي)')}</option></select></label>
      </ActForm>
    );
  };
  const Act = ({ a, act, children, ghost = true }) => (
    <form action={realAppAction}><input type="hidden" name="subject_id" value={id} /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="act" value={act} />
      <button className={`btn sm ${ghost ? 'ghost' : ''}`} style={ghost ? { color: 'var(--ink)', borderWidth: 1 } : undefined}>{children}</button></form>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <Link className="back" href={pre ? `/staff/lesson/${pre}` : `/staff/subjects/${id}`} style={{ color: 'var(--mut)' }}>‹ {pre ? lname[pre] : s.name}</Link>
      <h2>🌍 {t('Real-life application', 'التطبيق في الحياة الواقعية')}: <span dir="auto">{s.name}</span></h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Show students where the science of a lesson is used in real life: a short explanation, a picture and a link. Link it to one lesson, a group of lessons, or every lesson. Students who can open the lesson see it under the lesson video and on the course page.', 'وضّح للطلاب فين العلم اللي في الدرس بيتستخدم في الحياة الواقعية: شرح قصير وصورة ورابط. اربطه بدرس واحد أو مجموعة دروس أو كل الدروس. يراه الطلاب الذين يمكنهم فتح الدرس تحت فيديو الشرح وفي صفحة الكورس.')}</p>

      <h3>{t('Added', 'المضاف')} <span className="mut small">({apps.length})</span></h3>
      {!apps.length && <p className="panel mut">{t('Nothing yet. Add the first one below.', 'لا يوجد شيء بعد. أضف أول واحد بالأسفل.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {apps.map((a, i) => (
          <div className="panel" key={a.id} style={{ opacity: a.live ? 1 : 0.75 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>
                <b dir="auto">{a.title}</b>{' '}
                {!a.live && <span className="tag bad">{t('Hidden', 'مخفي')}</span>}{' '}
                <span className="small mut">{(a.lesson_ids || []).length
                  ? (a.lesson_ids || []).map((x) => lname[x]).filter(Boolean).join(' · ')
                  : t('Every lesson in the course', 'كل دروس الكورس')}</span>
              </span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {i > 0 && <Act a={a} act="up">↑</Act>}
                {i < apps.length - 1 && <Act a={a} act="down">↓</Act>}
                <Act a={a} act={a.live ? 'off' : 'on'}>{a.live ? t('Hide', 'إخفاء') : t('Show', 'إظهار')}</Act>
                <form action={realAppAction}><input type="hidden" name="subject_id" value={id} /><input type="hidden" name="id" value={a.id} /><input type="hidden" name="act" value="del" /><ConfirmButton /></form>
              </span>
            </div>
            <details style={{ marginTop: 6 }}><summary className="small">{t('See it as a student', 'شاهده كطالب')}</summary>
              <RealApps rows={[{ id: a.id, title: a.title, body: a.body, image: a.image_path, link: a.link }]} pics={pics} bare />
            </details>
            <details><summary className="small">{t('Edit', 'تعديل')}</summary><AppForm a={a} /></details>
          </div>
        ))}
      </div>

      <div className="panel" id="add" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>{t('Add a real-life application', 'إضافة تطبيق في الحياة الواقعية')}</h3>
        <AppForm />
      </div>
    </div></div>
  );
}
