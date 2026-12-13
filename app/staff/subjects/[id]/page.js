import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { deleteItem, moveLesson, setOverride } from '@/app/actions/staff';
import EmailAccess from '@/app/staff/students/EmailAccess';
import { fmtDur, KIND } from '@/lib/util';
import ConfirmButton from '@/components/Confirm';

const OK = { lesson: 'اتضافت الحصة ✓', edit: 'اتحفظ التعديل ✓', review: 'اتضافت المراجعة ✓', material: 'اتضاف الملف ✓' };
const Del = ({ type, id }) => (
  <form action={deleteItem}><input type="hidden" name="type" value={type} /><input type="hidden" name="id" value={id} /><ConfirmButton>حذف</ConfirmButton></form>
);
const Move = ({ id, dir }) => (
  <form action={moveLesson}><input type="hidden" name="id" value={id} /><input type="hidden" name="dir" value={dir} />
    <button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} aria-label={dir === 'up' ? 'لفوق' : 'لتحت'}>{dir === 'up' ? '↑' : '↓'}</button></form>
);

export default async function SubjectContent({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const { sb, user, profile } = await requireTeacher();
  const { data: s } = await sb.from('subjects').select('id, name, teacher_id, universities(name)').eq('id', id).single();
  if (!s || !(await canManage(sb, s.id))) notFound();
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
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>‹ موادي</Link>
      <h2>{s.name} <span className="small mut">· {s.universities?.name}</span></h2>
      {OK[sp?.ok] && <p className="okmsg">{OK[sp.ok]}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
        <Link className="btn big" href={`/staff/lesson/new?subject=${s.id}`}>🎬 ضيف حصة</Link>
        <Link className="btn dark" href={`/staff/subjects/${s.id}/add?type=review`}>➕ مراجعة كويز / ميد / فاينل</Link>
        <Link className="btn dark" href={`/staff/subjects/${s.id}/add?type=material`}>➕ كتاب أو بنك أسئلة</Link>
      </div>

      <div className="panel">
        <h3>الحصص ({lessons?.length || 0})</h3>
        {!lessons?.length && <div className="empty"><div className="em">🎬</div><p>لسه مفيش حصص. دوس «ضيف حصة» وحط لينك الفيديو.</p></div>}
        {(lessons || []).map((l, i) => (
          <div className="lcard" key={l.id}>
            <span><b>{i + 1}. {l.title}</b>{l.free_preview && <span className="tag ok"> مجانية</span>}<br />
              <span className="small mut">{fmtDur(l.duration_min) || ''} فيديو {yes(v[l.id]?.video_url || l.bunny_video_id)} · PDF {yes(l.pdf_path || v[l.id]?.pdf_url)} · حل {yes(l.solution_path || v[l.id]?.solution_pdf_url)} · فيديو حل {yes(v[l.id]?.solution_url || l.solution_video_id)}</span></span>
            <span className="acts">
              <Link className="btn sm" href={`/staff/lesson/${l.id}`}>تعديل</Link>
              <Move id={l.id} dir="up" /><Move id={l.id} dir="down" />
              <Del type="lesson" id={l.id} />
            </span>
          </div>
        ))}
      </div>

      <div className="two" style={{ marginTop: 18 }}>
        <EmailAccess subjectId={s.id} lessons={(lessons || []).map((l) => ({ id: l.id, title: l.title, position: l.position }))} />
        <div className="panel">
          <h3>داخلين المادة ({opened?.length || 0} طالب)</h3>
          {!opened?.length && <p className="mut">لسه ما فتحتهاش لحد. اكتب إيميلات الطلبة في الخانة اللي جنبها.</p>}
          {(opened || []).map((o) => (
            <div className="lcard" key={o.student_id}>
              <span><b>{o.profiles?.full_name || '—'}</b> · {o.state === 'all' ? 'كل المحاضرات' : `${Math.min(lessonCount, (openN[o.student_id] || 0) + freeCount)} من ${lessonCount} محاضرة`}<br /><span className="small mut" dir="ltr">{o.profiles?.email}</span></span>
              <span style={{ display: 'flex', gap: 6 }}>
                <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?q=${encodeURIComponent(o.profiles?.email || '')}&s=${o.student_id}`}>المحاضرات</Link>
                <form action={setOverride}>
                  <input type="hidden" name="student_id" value={o.student_id} />
                  <input type="hidden" name="subject_id" value={s.id} />
                  <input type="hidden" name="state" value="locked" />
                  <button className="btn sm del">🔒 اقفل</button>
                </form>
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="two" style={{ marginTop: 18 }}>
        <div className="panel">
          <h3>المراجعات</h3>
          {!reviews?.length && <p className="mut">مفيش مراجعات لسه.</p>}
          {(reviews || []).map((r) => (
            <div className="lcard" key={r.id}><span><b>{KIND[r.kind]}:</b> {r.title}<br /><span className="small mut">فيديو {yes(r.review_videos?.video_url || r.review_videos?.[0]?.video_url || r.bunny_video_id)} · PDF {yes(r.pdf_path || r.review_videos?.pdf_url || r.review_videos?.[0]?.pdf_url)}</span></span><Del type="review" id={r.id} /></div>
          ))}
        </div>
        <div className="panel">
          <h3>الكتب وبنوك الأسئلة</h3>
          {!mats?.length && <p className="mut">مفيش ملفات لسه.</p>}
          {(mats || []).map((m) => (
            <div className="lcard" key={m.id}><span><b>{KIND[m.kind]}:</b> {m.title}</span><Del type="material" id={m.id} /></div>
          ))}
        </div>
      </div>
    </div></div>
  );
}
