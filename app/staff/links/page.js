import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { trackName, sortTracks } from '@/lib/tracks';
import CopyBtn from '@/components/CopyBtn';
import CoursePack from '@/components/CoursePack';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Course links' };

const UUID = /^[0-9a-f-]{36}$/i;
const ITEM = {
  video: ['Video', 'فيديو'], sheet: ['Sheet', 'ملزمة'], solution_pdf: ['Solution PDF', 'ملف الحل'], solution_video: ['Solution video', 'فيديو الحل'],
  questions: ['Questions', 'أسئلة'], answers: ['Answers', 'إجابات'],
};
const REVIEW = { quiz: ['Quiz review', 'مراجعة كويز'], mid: ['Midterm review', 'مراجعة ميدتيرم'], final: ['Final review', 'مراجعة فاينل'] };

// Round 32, the admin only: the raw YouTube and Google Drive links behind every teacher's lessons, reviews and
// files, to open or copy and review their work. Teachers, the admin team and students never see this page;
// students keep getting the lessons through the site's player only.
export default async function CourseLinks({ searchParams }) {
  await requireAdmin();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const ad = supabaseAdmin();
  const { data: subs0 } = await ad.from('subjects').select('id, name, teacher_id, university_id, universities(name, short, kind, position), teacher:profiles!subjects_teacher_id_fkey(id, full_name, role)').order('name').limit(500);
  const subs = subs0 || [];
  // the teachers who own courses, with how many courses each
  const teachers = [];
  for (const s of subs) {
    const id = s.teacher_id || 'none';
    let x = teachers.find((y) => y.id === id);
    if (!x) teachers.push(x = { id, name: s.teacher?.full_name || t('No teacher', 'بدون مدرس'), n: 0 });
    x.n++;
  }
  teachers.sort((a, b) => a.name.localeCompare(b.name));
  const who = UUID.test(String(sp?.teacher || '')) ? sp.teacher : (teachers.length === 1 ? teachers[0].id : null);
  const mine = who ? subs.filter((s) => s.teacher_id === who) : [];
  const ids = mine.map((s) => s.id);
  let lessons = [], reviews = [], materials = [], items = [], lv = [], rv = [], ml = [], il = [];
  if (ids.length) {
    [{ data: lessons }, { data: reviews }, { data: materials }] = await Promise.all([
      ad.from('lessons').select('id, title, position, subject_id').in('subject_id', ids).order('position').limit(1000),
      ad.from('reviews').select('id, title, kind, subject_id').in('subject_id', ids).limit(300),
      ad.from('materials').select('id, title, kind, subject_id').in('subject_id', ids).limit(300),
    ]);
    lessons ||= []; reviews ||= []; materials ||= [];
    const lIds = lessons.map((l) => l.id), rIds = reviews.map((r) => r.id), mIds = materials.map((m) => m.id);
    const or = [lIds.length && `lesson_id.in.(${lIds.join(',')})`, rIds.length && `review_id.in.(${rIds.join(',')})`, mIds.length && `material_id.in.(${mIds.join(',')})`].filter(Boolean).join(',');
    [{ data: lv }, { data: rv }, { data: ml }, { data: items }] = await Promise.all([
      lIds.length ? ad.from('lesson_videos').select('lesson_id, video_url, solution_url, pdf_url, solution_pdf_url').in('lesson_id', lIds) : { data: [] },
      rIds.length ? ad.from('review_videos').select('review_id, video_url, pdf_url').in('review_id', rIds) : { data: [] },
      mIds.length ? ad.from('material_links').select('material_id, file_url').in('material_id', mIds) : { data: [] },
      or ? ad.from('content_items').select('id, kind, title, lesson_id, review_id, material_id, position').or(or).order('position').limit(3000) : { data: [] },
    ]);
    items ||= [];
    const iIds = items.map((i) => i.id);
    for (let i = 0; i < iIds.length; i += 300) {
      const { data } = await ad.from('content_item_links').select('item_id, url').in('item_id', iIds.slice(i, i + 300));
      il.push(...(data || []));
    }
  }
  const urlOf = Object.fromEntries(il.filter((x) => x.url).map((x) => [x.item_id, x.url]));
  const linksFor = (key, id, base) => {
    const out = [...base];
    for (const it of items.filter((i) => i[key] === id)) if (urlOf[it.id]) out.push([it.title || t(...(ITEM[it.kind] || ['Item', 'عنصر'])), urlOf[it.id]]);
    return out.filter(([, u]) => u);
  };
  const Links = ({ list }) => (!list.length ? <p className="small mut" style={{ margin: '4px 0' }}>{t('No links (or an uploaded file only).', 'لا توجد روابط (أو ملف مرفوع فقط).')}</p> : (
    <div className="lnklist">
      {list.map(([label, u], i) => (
        <div className="lnkrow" key={i}>
          <span className="small"><b>{label}</b></span>
          <a href={u} target="_blank" rel="noopener noreferrer" dir="ltr" className="small lnkurl">{u}</a>
          <CopyBtn text={u} />
        </div>
      ))}
    </div>
  ));
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{t('Course links', 'روابط الكورسات')}</h2>
      <p className="small mut">{t('The YouTube and Google Drive links behind every teacher’s lessons, so you can open or copy them and review the work. Only you see this page; teachers, the admin team and students do not.', 'روابط يوتيوب وجوجل درايف لكل حصص المدرسين وملفاتهم، لفتحها أو نسخها ومراجعة الشغل. هذه الصفحة تظهر لك فقط، ولا يراها المدرسون أو التيم الإداري أو الطلاب.')}</p>
      <div className="rqtabs" style={{ flexWrap: 'wrap', marginBottom: 14 }}>
        {teachers.map((x) => (
          <Link key={x.id} className={`rqtab ${who === x.id ? 'on' : ''}`} href={`/staff/links?teacher=${x.id}`}>{x.name} <span className="rqn">{x.n}</span></Link>
        ))}
      </div>
      {!teachers.length && <p className="mut">{t('No courses yet.', 'لا توجد كورسات بعد.')}</p>}
      {teachers.length > 0 && !who && <p className="panel mut">{t('Choose a teacher.', 'اختر مدرسًا.')}</p>}
      {sortTracks(mine.map((s) => ({ ...s.universities, _s: s }))).map(({ _s: s }) => {
        const ls = lessons.filter((l) => l.subject_id === s.id);
        const rs = reviews.filter((r) => r.subject_id === s.id);
        const ms = materials.filter((m) => m.subject_id === s.id);
        return (
          <details className="panel lnkcourse" key={s.id} open={mine.length === 1}>
            <summary><b>{s.name}</b> <span className="small mut">· {trackName(s.universities, t)} · {t(`${ls.length} lessons`, `${ls.length} حصة`)}</span></summary>
            <p className="small" style={{ margin: '6px 0' }}><CoursePack id={s.id} name={s.name} /></p>
            <p className="small mut" style={{ margin: '0 0 6px' }}>{t('A zip with a folder per lesson, a links file in each, the files kept on the site, and an index.html at the top. YouTube and Google Drive items come as links.', 'ملف مضغوط فيه فولدر لكل حصة بالترتيب، وفي كل فولدر ملف روابط، والملفات المرفوعة على الموقع، وصفحة index.html فوق. فيديوهات يوتيوب وملفات جوجل درايف بتيجي كروابط.')}</p>
            {ls.map((l, i) => {
              const v = lv.find((x) => x.lesson_id === l.id) || {};
              return (
                <div className="lnkitem" key={l.id}>
                  <h4>{i + 1}. {l.title} <Link className="small" href={`/staff/lesson/${l.id}`}>{t('Open', 'فتح')}</Link></h4>
                  <Links list={linksFor('lesson_id', l.id, [[t('Lesson video', 'فيديو الحصة'), v.video_url], [t('Solution video', 'فيديو الحل'), v.solution_url], [t('Lesson PDF', 'ملف الحصة'), v.pdf_url], [t('Solution PDF', 'ملف الحل'), v.solution_pdf_url]])} />
                </div>
              );
            })}
            {rs.map((r) => {
              const v = rv.find((x) => x.review_id === r.id) || {};
              return (
                <div className="lnkitem" key={r.id}>
                  <h4>{t(...(REVIEW[r.kind] || ['Review', 'مراجعة']))}: {r.title}</h4>
                  <Links list={linksFor('review_id', r.id, [[t('Video', 'فيديو'), v.video_url], [t('PDF', 'ملف'), v.pdf_url]])} />
                </div>
              );
            })}
            {ms.map((m) => (
              <div className="lnkitem" key={m.id}>
                <h4>{m.kind === 'bank' ? t('Question bank', 'بنك أسئلة') : t('Book', 'كتاب')}: {m.title}</h4>
                <Links list={linksFor('material_id', m.id, [[t('File', 'ملف'), ml.find((x) => x.material_id === m.id)?.file_url]])} />
              </div>
            ))}
            {!ls.length && !rs.length && !ms.length && <p className="small mut">{t('Nothing added to this course yet.', 'لم يُضف شيء لهذا الكورس بعد.')}</p>}
          </details>
        );
      })}
    </div></div>
  );
}
