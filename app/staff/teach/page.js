import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { myTeachingIds } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import { initials, since } from '@/lib/util';
import { trackName, sortTracks, courseScope } from '@/lib/tracks';
import { togglePin } from '@/app/actions/pins';
import Avatar from '@/components/Avatar';
import ModeSwitch from '@/components/ModeSwitch';
import PushSetup from '@/components/PushSetup';
import FacultySwitch, { inFaculty } from '@/components/FacultySwitch';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My teaching' };

const NONE = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f-]{36}$/i;

// The admin's teaching home: pinned courses first, then universities and tracks; picking one lists its courses.
export default async function TeachHome({ searchParams }) {
  const sp = await searchParams;
  const { sb, user, profile } = await requireStaff();
  if (profile.role !== 'admin') redirect('/staff');
  const { lang, t } = await getT();
  const facs = await getFaculties();
  const fac = facs.some((f) => f.key === sp?.fac) ? sp.fac : '';
  const ids = await myTeachingIds(sb, user);
  const in_ = ids.length ? ids : [NONE];
  const now = new Date().toISOString();
  const [{ data: subs }, { data: unis }, { data: pins }, { data: ovs }, { data: subsNow }, { data: hidden }, { data: waitingChats, count: waiting }, { count: toMark }] = await Promise.all([
    sb.from('subjects').select('id, name, name_en, code, color, published, faculty, level, university_id, universities(name, kind, position), lessons(count)').in('id', in_).order('name'),
    sb.from('universities').select('id, name, short, kind, position'),
    sb.from('staff_pins').select('subject_id, created_at').eq('staff_id', user.id).order('created_at'),
    sb.from('access_overrides').select('student_id, subject_id, state').in('subject_id', in_).is('lesson_id', null).limit(20000),
    sb.from('subscriptions').select('student_id, subject_id').in('subject_id', in_).lte('starts_at', now).gte('ends_at', now).limit(20000),
    sb.from('profiles').select('id').eq('role', 'student').or('is_test.eq.true,blocked.eq.true,removed_at.not.is.null').limit(5000),
    sb.from('chats').select('id, title, waiting_since, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path)', { count: 'exact' })
      .in('subject_id', in_).eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since', { ascending: true }).limit(5),
    sb.from('lesson_submissions').select('id', { count: 'exact', head: true }).in('subject_id', in_).eq('status', 'sent'),
  ]);
  // a student counts in a course when it is open for them (by you or a subscription) and not locked
  const skip = new Set((hidden || []).map((p) => p.id));
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => `${o.student_id}:${o.subject_id}`));
  const per = {};
  const all = new Set();
  const put = (st, sid) => {
    if (skip.has(st) || locked.has(`${st}:${sid}`)) return;
    (per[sid] ??= new Set()).add(st);
    all.add(st);
  };
  for (const o of ovs || []) if (o.state !== 'locked') put(o.student_id, o.subject_id);
  for (const s of subsNow || []) put(s.student_id, s.subject_id);

  const list = (subs || []).filter((s) => inFaculty(s, fac));
  const pinned = new Set((pins || []).map((p) => p.subject_id));
  const pinnedList = (pins || []).map((p) => list.find((s) => s.id === p.subject_id)).filter(Boolean);
  const count = {};
  for (const s of list) count[s.university_id] = (count[s.university_id] || 0) + 1;
  const tracks = sortTracks(unis || []);
  const track = UUID.test(String(sp?.track || '')) ? tracks.find((u) => u.id === sp.track) : null;
  const inTrack = track ? list.filter((s) => s.university_id === track.id) : [];
  const first = profile.full_name?.split(' ')[0];

  const row = (s) => (
    <div className="pinrow" key={s.id}>
      <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
      <span className="body">
        <b>{s.name}</b>
        <span className="small mut">{trackName(s.universities, t)}{courseScope(s, t) ? ` · ${courseScope(s, t)}` : ''} · {per[s.id]?.size || 0} {t('students', 'طالب')} · {s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}{s.published ? '' : ` · ${t('Hidden', 'مخفي')}`}</span>
      </span>
      <span className="acts">
        <Link className="btn sm" href={`/staff/lesson/new?subject=${s.id}`}>{t('Add lesson', 'إضافة درس')}</Link>
        <Link className="btn sm dark" href={`/staff/subjects/${s.id}`}>{t('Content', 'المحتوى')}</Link>
        <form action={togglePin}>
          <input type="hidden" name="subject_id" value={s.id} />
          <input type="hidden" name="pin" value={pinned.has(s.id) ? '0' : '1'} />
          <button className="btn sm ghost" style={{ color: 'var(--ink)' }}>{pinned.has(s.id) ? t('Unpin', 'إزالة التثبيت') : t('Pin', 'تثبيت')}</button>
        </form>
      </span>
    </div>
  );

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 980 }}>
      <div className="teachhead">
        <h2 style={{ margin: 0 }}>{t('My teaching', 'التدريس')}{first ? <span className="mut" style={{ fontWeight: 600 }}> · {first}</span> : null}</h2>
        <ModeSwitch mode="teach" lang={lang} className="inpage" />
      </div>
      <PushSetup compact />
      <div className="minicounts">
        <Link href="/staff/subjects?mine=1"><b>{all.size}</b><span>{t('Students', 'الطلاب')}</span></Link>
        <Link href="/staff/chats?mine=1"><b>{waiting || 0}</b><span>{t('Unanswered messages', 'رسائل بلا رد')}</span></Link>
        <Link href="/staff/submissions"><b>{toMark || 0}</b><span>{t('Homework to check', 'واجبات للمراجعة')}</span></Link>
        <Link href="/staff/lesson/new" className="add"><b>+</b><span>{t('New lesson', 'درس جديد')}</span></Link>
      </div>

      <FacultySwitch t={t} facs={facs} current={fac} base="/staff/teach" params={{ track: track?.id || '' }} admin />

      <h3 style={{ marginTop: 22 }}>{t('Pinned courses', 'الكورسات المثبتة')}</h3>
      {pinnedList.length ? <div className="pinlist">{pinnedList.map(row)}</div>
        : <p className="mut small">{t('Pin the courses you are working on now to reach them quickly from here.', 'ثبّت الكورسات التي تعمل عليها الآن للوصول إليها بسرعة من هنا.')}</p>}

      {track ? (
        <>
          <h3 style={{ marginTop: 22 }}>
            <Link href={fac ? `/staff/teach?fac=${fac}` : '/staff/teach'} className="mut" style={{ textDecoration: 'none' }}>{t('Universities', 'الجامعات')}</Link> ‹ {trackName(track, t)}
          </h3>
          {inTrack.length ? <div className="pinlist">{inTrack.map(row)}</div> : (
            <div className="empty"><h3>{t('No courses of yours here', 'لا توجد كورسات لك هنا')}</h3>
              <Link className="btn sm" href="/staff/subjects/new">{t('Add a course', 'إضافة كورس')}</Link>
            </div>
          )}
        </>
      ) : (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Universities', 'الجامعات')}</h3>
          <div className="tracklist" style={{ marginTop: 8 }}>
            {tracks.map((u) => (
              <Link key={u.id} className="trackrow" href={`/staff/teach?track=${u.id}${fac ? `&fac=${fac}` : ''}`}>
                <b>{trackName(u, t)}</b>
                <span className="mut small">{count[u.id] || 0} {t('courses', 'كورس')} ›</span>
              </Link>
            ))}
          </div>
        </>
      )}

      {!!waitingChats?.length && (
        <div className="panel" style={{ marginTop: 22 }}>
          <h3 style={{ margin: '0 0 8px' }}>{t('Awaiting your reply', 'بانتظار ردك')}</h3>
          <div className="chatlist">
            {waitingChats.map((c) => (
              <Link key={c.id} className="chatrow" href={`/staff/chats/${c.id}`}>
                <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={40} />
                <span className="body"><b>{c.student?.full_name || t('Student', 'طالب')}</b><span className="small mut" style={{ display: 'block' }}>{c.title} · {c.subjects?.name}</span></span>
                <span className="small mut">{since(c.waiting_since, lang)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div></div>
  );
}
