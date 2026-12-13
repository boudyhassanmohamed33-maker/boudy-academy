import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { saveDiscount } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import PriceTag from '@/components/PriceTag';
import { canManage } from '@/lib/staff';
import { deleteItem, moveLesson, setOverride } from '@/app/actions/staff';
import EmailAccess from '@/app/staff/students/EmailAccess';
import { fmtDur, KIND } from '@/lib/util';
import ConfirmButton from '@/components/Confirm';
import CoverUpload from '@/components/CoverUpload';
import { coverUrl } from '@/components/CourseCard';
import { getT } from '@/lib/lang';

const OK = { lesson: ['Lesson added.', 'تمت إضافة الدرس.'], edit: ['Changes saved.', 'تم حفظ التغييرات.'], review: ['Review added.', 'تمت إضافة المراجعة.'], material: ['File added.', 'تمت إضافة الملف.'] };
const Del = ({ type, id }) => (
  <form action={deleteItem}><input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} /><ConfirmButton /></form>
);
const Move = ({ id, dir, t }) => (
  <form action={moveLesson}><input type="hidden" name="id" value={id} /><input type="hidden" name="dir" value={dir} />
    <button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} aria-label={dir === 'up' ? t('Move up', 'تحريك لأعلى') : t('Move down', 'تحريك لأسفل')}>{dir === 'up' ? '↑' : '↓'}</button></form>
);

export default async function SubjectContent({ params, searchParams }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const sp = await searchParams;
  const { sb, user, profile } = await requireViewer();
  const looker = profile.role === 'manager', admin = profile.role === 'admin';
  const { data: s } = await sb.from('subjects').select('id, name, teacher_id, month_price, discount_on, discount_price, cover_path, universities(name)').eq('id', id).single();
  if (!s || !(looker || (await canManage(sb, s.id)))) notFound();
  const [{ data: lessons }, { data: reviews }, { data: mats }, { data: lv }, { data: opened }, { data: partOpen }] = await Promise.all([
    sb.from('lessons').select('*').eq('subject_id', id).order('position'),
    sb.from('reviews').select('*, review_videos(video_url, pdf_url)').eq('subject_id', id).order('created_at'),
    sb.from('materials').select('*').eq('subject_id', id).order('created_at'),
    sb.from('lesson_videos').select('lesson_id, video_url, solution_url, pdf_url, solution_pdf_url'),
    sb.from('access_overrides').select('student_id, state, profiles(full_name, email)').eq('subject_id', id).is('lesson_id', null).in('state', ['open', 'all']),
    sb.from('access_overrides').select('student_id, lesson_id').eq('subject_id', id).not('lesson_id', 'is', null).eq('state', 'open'),
  ]);
  const lessonCount = lessons?.length || 0;
  const freeCount = (lessons || []).filter((l) => l.free_preview).length;
  const openN = (partOpen || []).reduce((m, o) => { m[o.student_id] = (m[o.student_id] || 0) + 1; return m; }, {});
  const v = Object.fromEntries((lv || []).map((x) => [x.lesson_id, x]));
  const yes = (x) => (x ? '✓' : '—');
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>{t('‹ Courses', '‹ الكورسات')}</Link>
      <h2>{s.name} <span className="small mut">· {s.universities?.name}</span></h2>
      {OK[sp?.ok] && <p className="okmsg">{t(...OK[sp.ok])}</p>}
      {looker && <p className="small mut">{t('View only. Changes to access, fees and discounts are sent to the admin for approval from the Students page and here.', 'للاطلاع فقط. التغييرات في الوصول والرسوم والخصومات تُرسل إلى المدير للموافقة من صفحة الطلاب ومن هنا.')}</p>}
      {!looker && (
        <details className="panel" style={{ marginBottom: 16 }} open={!s.cover_path}>
          <summary><b>{t('Course cover picture', 'صورة غلاف الكورس')}</b> <span className="small mut">{s.cover_path ? '· set' : '· not set yet'}</span></summary>
          <CoverUpload subjectId={s.id} current={coverUrl(s.cover_path)} />
        </details>
      )}
      {(admin || looker) && Number(s.month_price) > 0 && (
        <details className="panel" style={{ marginBottom: 16 }}>
          <summary><b>{t('Discount', 'الخصم')}</b> <PriceTag s={s} /></summary>
          <ActForm action={saveDiscount} submit={looker ? t('Send to the admin', 'إرسال إلى المدير') : t('Save discount', 'حفظ الخصم')}>
            <input type="hidden" name="subject_id" value={s.id} />
            <div className="row2">
              <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="discount_on" defaultChecked={!!s.discount_on} />{' '}{t('Discount on', 'تفعيل الخصم')}</label>
              <label className="f">{t('Discounted price (EGP)', 'السعر بعد الخصم (جنيه)')}<input type="number" name="discount_price" min="0" step="1" defaultValue={s.discount_price ?? ''} /></label>
            </div>
          </ActForm>
        </details>
      )}
      {!looker && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        <Link className="btn big" href={`/staff/lesson/new?subject=${s.id}`}>{t('Add lesson', 'إضافة درس')}</Link>
        <Link className="btn dark" href={`/staff/subjects/${s.id}/add?type=review`}>{t('Add review', 'إضافة مراجعة')}</Link>
        <Link className="btn dark" href={`/staff/subjects/${s.id}/add?type=material`}>{t('Add book or question bank', 'إضافة كتاب أو بنك أسئلة')}</Link>
      </div>}

      <div className="panel">
        <h3>Lessons ({lessons?.length || 0})</h3>
        {!lessons?.length && <div className="empty"><div className="em">🎬</div><p>{t('No lessons yet.', 'لا توجد دروس بعد.')}</p></div>}
        {(lessons || []).map((l, i) => (
          <div className="lcard" key={l.id}>
            <span><b>{i + 1}. {l.title}</b>{l.free_preview && <span className="tag ok">{' '}{t('Free', 'مجاني')}</span>}<br />
              <span className="small mut">{fmtDur(l.duration_min) ? `${fmtDur(l.duration_min)} · ` : ''}Video {yes(v[l.id]?.video_url || l.bunny_video_id)} · PDF {yes(l.pdf_path || v[l.id]?.pdf_url)} · Solution {yes(l.solution_path || v[l.id]?.solution_pdf_url)} · Solution video {yes(v[l.id]?.solution_url || l.solution_video_id)}</span></span>
            {!looker && <span className="acts">
              <Link className="btn sm" href={`/staff/lesson/${l.id}`}>{t('Edit', 'تعديل')}</Link>
              <Move id={l.id} dir="up" t={t} /><Move id={l.id} dir="down" t={t} />
              <Del type="lesson" id={l.id} />
            </span>}
          </div>
        ))}
      </div>

      <div className="two" style={{ marginTop: 18 }}>
        {looker ? <div className="panel"><h3>{t('Open by email', 'فتح بالبريد الإلكتروني')}</h3><p className="small mut">{t('Use the Students page to ask the admin to open or lock courses.', 'استخدم صفحة الطلاب لتطلب من المدير فتح الكورسات أو إغلاقها.')}</p></div> : <EmailAccess subjectId={s.id} lessons={(lessons || []).map((l) => ({ id: l.id, title: l.title, position: l.position }))} />}
        <div className="panel">
          <h3>Enrolled ({opened?.length || 0})</h3>
          {!opened?.length && <p className="mut">{t('No students yet.', 'لا يوجد طلاب بعد.')}</p>}
          {(opened || []).map((o) => (
            <div className="lcard" key={o.student_id}>
              <span><b>{o.profiles?.full_name || '—'}</b> · {o.state === 'all' ? t('All lectures', 'كل المحاضرات') : t(`${Math.min(lessonCount, (openN[o.student_id] || 0) + freeCount)} of ${lessonCount} lectures`, `${Math.min(lessonCount, (openN[o.student_id] || 0) + freeCount)} من ${lessonCount} محاضرة`)}<br /><span className="small mut" dir="ltr">{o.profiles?.email}</span></span>
              <span style={{ display: 'flex', gap: 6 }}>
                <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?q=${encodeURIComponent(o.profiles?.email || '')}&s=${o.student_id}`}>{t('Lectures', 'المحاضرات')}</Link>
                {!looker && <form action={setOverride}>
                  <input type="hidden" name="student_id" value={o.student_id} />
                  <input type="hidden" name="subject_id" value={s.id} />
                  <input type="hidden" name="state" value="locked" />
                  <button className="btn sm del">{t('Lock', 'إغلاق')}</button>
                </form>}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="two" style={{ marginTop: 18 }}>
        <div className="panel">
          <h3>{t('Reviews', 'المراجعات')}</h3>
          {!reviews?.length && <p className="mut">{t('No reviews yet.', 'لا توجد مراجعات بعد.')}</p>}
          {(reviews || []).map((r) => (
            <div className="lcard" key={r.id}><span><b>{KIND[r.kind]}:</b> {r.title}<br /><span className="small mut">Video {yes(r.review_videos?.video_url || r.review_videos?.[0]?.video_url || r.bunny_video_id)} · PDF {yes(r.pdf_path || r.review_videos?.pdf_url || r.review_videos?.[0]?.pdf_url)}</span></span>{!looker && <Del type="review" id={r.id} />}</div>
          ))}
        </div>
        <div className="panel">
          <h3>{t('Books & question banks', 'الكتب وبنوك الأسئلة')}</h3>
          {!mats?.length && <p className="mut">{t('No files yet.', 'لا توجد ملفات بعد.')}</p>}
          {(mats || []).map((m) => (
            <div className="lcard" key={m.id}><span><b>{KIND[m.kind]}:</b> {m.title}</span>{!looker && <Del type="material" id={m.id} />}</div>
          ))}
        </div>
      </div>
    </div></div>
  );
}
