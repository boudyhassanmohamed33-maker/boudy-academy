import Link from 'next/link';
import { requireViewer } from '@/lib/auth';
import { scopeSubjects, myTeachingIds } from '@/lib/staff';
import { paymentsEnabled } from '@/lib/site';
import { fmtEGP, termPrice, initials } from '@/lib/util';
import PriceTag from '@/components/PriceTag';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import { staffName } from '@/lib/roles';
import { sortTracks, trackName, courseScope } from '@/lib/tracks';
import FacultySwitch, { inFaculty } from '@/components/FacultySwitch';

const OK = { new: ['Course added.', 'تمت إضافة الكورس.'], edit: ['Changes saved.', 'تم حفظ التغييرات.'] };

// First the tracks (MUST, Thanaweya Amma, 3rd prep, then the other universities); a click shows that track's courses.
export default async function StaffSubjects({ searchParams }) {
  const { lang, t } = await getT();
  const facs = await getFaculties();
  const { sb, user, profile } = await requireViewer();
  const looker = profile.role === 'manager';
  const sp = await searchParams;
  const fac = facs.some((f) => f.key === sp?.fac) ? sp.fac : '';
  let q = sb.from('subjects').select('*, universities(name, kind, position), lessons(count)').order('created_at', { ascending: false });
  // the admin's "My teaching" view: only the courses he explains himself
  const mineOnly = profile.role === 'admin' && sp?.mine === '1';
  if (mineOnly) { const ids = await myTeachingIds(sb, user); q = q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']); }
  // (scopeSubjects runs the query for the admin, so it comes last)
  const { data: subs0 } = await scopeSubjects(q, sb, user, profile);
  const subs = (subs0 || []).filter((s) => inFaculty(s, fac));
  const paid = paymentsEnabled();
  const admin = profile.role === 'admin';
  const all = (admin || looker) && !mineOnly;
  // the admin and the admin team see every track (even empty ones); teachers only the tracks of their courses
  const { data: unis } = all ? await sb.from('universities').select('id, name, short, kind, position').order('name') : { data: null };
  const { data: links } = all ? await sb.from('staff_subjects').select('subject_id, profiles(full_name, role, staff_track)') : { data: null };
  const teachersOf = (sub) => (links || []).filter((l) => l.subject_id === sub.id && l.profiles?.role === 'teacher').map((l) => staffName(l.profiles, lang, sub.universities?.kind === 'uni' ? 'uni' : 'school'));
  const tracks = new Map();
  for (const u of unis || []) tracks.set(u.id, { u, list: [] });
  for (const s of subs || []) {
    if (!tracks.has(s.university_id)) tracks.set(s.university_id, { u: { id: s.university_id, name: s.universities?.name, kind: s.universities?.kind, position: s.universities?.position }, list: [] });
    tracks.get(s.university_id).list.push(s);
  }
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''));
  const ordered = sortTracks([...tracks.values()].map((g) => ({ ...g.u, g }))).map((x) => x.g);
  // a teacher of both 3rd prep and Thanaweya Amma starts on 3rd prep
  const prepFirst = !all && !sp?.track && ordered.length > 1 && ordered.every((g) => g.u.kind === 'prep' || g.u.kind === 'school')
    ? ordered.find((g) => g.u.kind === 'prep') : null;
  const open = ordered.find((g) => g.u.id === sp?.track) || (ordered.length === 1 ? ordered[0] : prepFirst || null);
  const card = (s) => (
    <div className="sub" key={s.id}>
      <i className="wmk mk" aria-hidden="true" />
      <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
      <h3 style={{ margin: 0 }}>{s.name}</h3>
      {courseScope(s, t) && <span className="small"><span className="tag">{courseScope(s, t)}</span></span>}
      <span className="small mut">{all ? (teachersOf(s).length ? t('Teacher: ', 'المدرس: ') + teachersOf(s).join('، ') : t('No teacher yet', 'لا يوجد مدرس بعد')) : ''}{s.published ? '' : (all ? ' · ' : '') + t('Hidden from students', 'مخفي عن الطلاب')}</span>
      <span className="meta"><span>{s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}</span>{paid ? <><span className="tag or">{fmtEGP(s.month_price, lang)} {t('/ month', '/ شهر')}</span><span className="tag">{t('Term', 'الترم')} {fmtEGP(termPrice(s), lang)}</span></> : <PriceTag s={s} lang={lang} />}</span>
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
        {!looker && <Link className="btn sm" href={`/staff/lesson/new?subject=${s.id}`}>{t('Add lesson', 'إضافة درس')}</Link>}
        <Link className="btn sm dark" href={`/staff/subjects/${s.id}`}>{looker ? t('View', 'عرض') : t('Content & students', 'المحتوى والطلاب')}</Link>
        <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/exams?subject=${s.id}`}>{t('Exams', 'الاختبارات')}</Link>
        {admin && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/subjects/${s.id}/edit`}>{paid ? t('Price & details', 'السعر والتفاصيل') : t('Details', 'التفاصيل')}</Link>}
      </span>
    </div>
  );
  const kindText = (u) => (u.kind === 'school' ? t('School', 'مدرسة') : u.kind === 'prep' ? t('Preparatory', 'إعدادي') : t('University', 'جامعة'));
  return (
    <div className="band"><div className="wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{open ? <><Link href={(mineOnly ? '/staff/subjects?mine=1' : '/staff/subjects') + (fac ? `${mineOnly ? '&' : '?'}fac=${fac}` : '')} style={{ color: 'var(--mut)' }}>{all ? t('Courses', 'الكورسات') : t('My courses', 'كورساتي')}</Link> › {trackName(open.u, t)}</> : all ? t('Courses', 'الكورسات') : t('My courses', 'كورساتي')}</h2>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {admin && <Link className="btn" href={open ? `/staff/subjects/new?track=${open.u.id}${fac ? `&fac=${fac}` : ''}` : `/staff/subjects/new${fac ? `?fac=${fac}` : ''}`}>{t('New course', 'كورس جديد')}</Link>}
          {admin && !open && !mineOnly && <Link className="btn dark" href="/staff/universities">{t('Add a university', 'إضافة جامعة')}</Link>}
        </span>
      </div>
      {all && <FacultySwitch t={t} facs={facs} current={fac} base="/staff/subjects" params={{ track: open?.u.id || '' }} admin={admin} />}
      {OK[sp?.ok] && <p className="okmsg">{t(...OK[sp.ok])}</p>}
      {!open && (
        !ordered.length ? (
          <div className="empty" style={{ marginTop: 18 }}><div className="em">📚</div><h3>{mineOnly ? t('No courses of your own yet', 'لا توجد كورسات تشرحها بنفسك بعد') : t('No courses yet', 'لا توجد كورسات بعد')}</h3>{mineOnly ? <p className="mut">{t('A course counts as yours when you are its teacher and no other teacher is linked to it.', 'يُحسب الكورس لك إذا كنت مدرسه ولم يُربط به مدرس آخر.')}</p> : admin ? <Link className="btn big" href="/staff/subjects/new">{t('Add a course', 'إضافة كورس')}</Link> : <p className="mut">{t('Courses are assigned by the admin.', 'المدير هو من يسند الكورسات.')}</p>}</div>
        ) : (
          <div className="tracklist">
            {ordered.map((g) => (
              <Link key={g.u.id} className="trackrow" href={(mineOnly ? `/staff/subjects?mine=1&track=${g.u.id}` : `/staff/subjects?track=${g.u.id}`) + (fac ? `&fac=${fac}` : '')}>
                <span><b>{trackName(g.u, t)}</b>{g.u.short ? <span className="mut small"> · {g.u.short}</span> : null}<br /><span className="small mut">{kindText(g.u)}</span></span>
                <span className="tag">{g.list.length} {t(g.list.length === 1 ? 'course' : 'courses', 'كورس')}</span>
              </Link>
            ))}
          </div>
        )
      )}
      {open && (
        <section className="cgroup" style={{ marginTop: 16 }}>
          {open.list.length ? <div className="grid">{[...open.list].sort(byName).map(card)}</div>
            : <p className="mut small">{t('No courses here yet.', 'لا توجد كورسات هنا بعد.')}{admin && <> <Link href={`/staff/subjects/new?track=${open.u.id}`}>{t('Add one', 'أضف واحدًا')}</Link></>}</p>}
        </section>
      )}
    </div></div>
  );
}
