import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { setBlocked, setOverride } from '@/app/actions/staff';
import { paymentsEnabled } from '@/lib/site';
import EmailAccess from './EmailAccess';
import ConfirmButton from '@/components/Confirm';
import Avatar from '@/components/Avatar';

// subject: locked (default) / may enter (lectures one by one) / every lecture
const SEG_SUBJECT = [['', 'Locked', 'l'], ['open', 'Open', 'o'], ['all', 'All lessons', 'o']];
const SEG_LESSON = [['open', 'Open', 'o'], ['locked', 'Locked', 'l']];
// with payments on: normal = by subscription
const SEG_PAID = [['', 'Default', ''], ['all', 'Open', 'o'], ['locked', 'Locked', 'l']];
const SEG_LESSON_PAID = [['', 'Default', ''], ['open', 'Open', 'o'], ['locked', 'Locked', 'l']];

const Seg = ({ student, subject, lesson, cur, opts }) => {
  const now = opts === SEG_SUBJECT && cur === 'locked' ? '' : (cur || '');
  return (
  <span className="seg">
    {opts.map(([v, t, c]) => (
      <form action={setOverride} key={v} style={{ display: 'contents' }}>
        <input type="hidden" name="student_id" value={student} />
        <input type="hidden" name="subject_id" value={subject} />
        {lesson && <input type="hidden" name="lesson_id" value={lesson} />}
        <input type="hidden" name="state" value={v} />
        <button className={now === v ? `on ${c}` : ''} aria-pressed={now === v}>{t}</button>
      </form>
    ))}
  </span>
  );
};

export default async function Students({ searchParams }) {
  const { sb, user, profile } = await requireTeacher();
  const sp = await searchParams;
  const paid = paymentsEnabled();
  let mq = sb.from('subjects').select('id, name, lessons(id, title, position)').order('name');
  mq = await scopeSubjects(mq, sb, user, profile);
  const { data: mySubjects } = await mq;
  const term = String(sp?.q || '').trim().replace(/[%,()]/g, '');
  let q = sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, avatar_path, universities(name)').eq('role', 'student').order('created_at', { ascending: false }).limit(40);
  if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%`);
  const { data: students } = await q;

  let detail = null;
  if (sp?.s) {
    const { data: st } = await sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, avatar_path, guardian_name, guardian_phone, school_name, grade, city, universities(name, kind)').eq('id', sp.s).eq('role', 'student').single();
    if (st) {
      let sq = sb.from('subjects').select('id, name, lessons(id, title, position, free_preview)').order('name');
      sq = await scopeSubjects(sq, sb, user, profile);
      const [{ data: subjects }, { data: ovs }, { data: subsc }] = await Promise.all([
        sq,
        sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', st.id),
        sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', st.id).gte('ends_at', new Date().toISOString()),
      ]);
      detail = { st, subjects: subjects || [], ovs: ovs || [], subsc: subsc || [] };
    }
  }

  return (
    <div className="band"><div className="wrap two">
      <div>
        <h2>Students</h2>
        <EmailAccess subjects={mySubjects || []} />
        <form className="row2" style={{ marginBottom: 14 }}>
          <input type="text" name="q" defaultValue={term} placeholder="Search by name, email or mobile" />
          <button className="btn sm dark">Search</button>
        </form>
        <div className="cards">
          {(students || []).map((s) => (
            <div className={`stu ${s.blocked ? 'off' : ''}`} key={s.id}>
              <div className="top">
                <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={s.id} path={s.avatar_path} name={s.full_name} size={40} /><span><b>{s.full_name}</b> <span className="small mut">{s.email}</span><br /><span className="small mut">{s.phone}</span> · <span className="small mut">{s.universities?.name || 'No track'}</span></span></span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {s.blocked && <span className="tag bad">Banned</span>}
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?s=${s.id}${term ? `&q=${encodeURIComponent(term)}` : ''}`}>Manage</Link>
                </span>
              </div>
            </div>
          ))}
          {!students?.length && <p className="mut">No students found.</p>}
        </div>
      </div>
      <div>
        {!detail ? <p className="panel mut">Select a student.</p> : (
          <div className="panel">
            <div className="top" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Avatar id={detail.st.id} path={detail.st.avatar_path} name={detail.st.full_name} size={56} /><span><h3 style={{ margin: 0 }}>{detail.st.full_name}</h3><span className="small mut">{detail.st.email} · {detail.st.phone}</span></span></span>
              {profile.role === 'admin' ? (
                <form action={setBlocked}>
                  <input type="hidden" name="student_id" value={detail.st.id} />
                  <input type="hidden" name="blocked" value={detail.st.blocked ? 'false' : 'true'} />
                  {detail.st.blocked ? <button className="btn sm">Lift ban</button>
                    : <ConfirmButton msg="Ban this student? They will not be able to use the site until the ban is lifted.">Ban from site</ConfirmButton>}
                </form>
              ) : detail.st.blocked ? <span className="tag bad">Banned</span> : null}
            </div>
            <div className="sumry small" style={{ marginTop: 12 }}>
              <span>Track: <b>{detail.st.universities?.kind === 'school' ? 'Thanaweya Amma' : detail.st.universities?.name || '—'}</b></span>
              {(detail.st.school_name || detail.st.grade) && <span>{detail.st.universities?.kind === 'school' ? 'School' : 'Faculty'}: <b>{[detail.st.school_name, detail.st.grade].filter(Boolean).join(' · ')}</b></span>}
              {detail.st.guardian_phone && <span>Parent or guardian: <b>{[detail.st.guardian_name, detail.st.guardian_phone].filter(Boolean).join(' · ')}</b></span>}
              {detail.st.city && <span>City: <b>{detail.st.city}</b></span>}
            </div>
            {detail.subjects.map((s) => {
              const sOv = detail.ovs.find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
              const subd = detail.subsc.find((x) => x.subject_id === s.id);
              const entered = sOv === 'open' || sOv === 'all' || (paid && subd && sOv !== 'locked');
              const lessonsSorted = (s.lessons || []).sort((a, b) => a.position - b.position);
              const lCur = (l) => {
                const o = detail.ovs.find((x) => x.lesson_id === l.id)?.state;
                if (paid) return o || '';
                return o || (sOv === 'all' || l.free_preview ? 'open' : 'locked');
              };
              const nOpen = lessonsSorted.filter((l) => lCur(l) === 'open').length;
              return (
                <details className="box" key={s.id} open={detail.subjects.length === 1}>
                  <summary>{s.name} {paid && subd ? <span className="tag ok">Subscribed</span> : null}{' '}
                    {sOv === 'all' ? <span className="tag ok">All lessons</span>
                      : sOv === 'open' ? <span className="tag ok">Open · {nOpen} of {lessonsSorted.length} lessons</span>
                      : sOv === 'locked' ? <span className="tag bad">Locked</span> : null}</summary>
                  <div className="acc">
                    <div className="lrow"><b>Course</b><Seg student={detail.st.id} subject={s.id} cur={sOv} opts={paid ? SEG_PAID : SEG_SUBJECT} /></div>
                    {!entered ? <p className="small mut">Open the course first.</p>
                      : lessonsSorted.map((l, i) => (
                      <div className="lrow" key={l.id}><span>{i + 1}. {l.title}</span>
                        <Seg student={detail.st.id} subject={s.id} lesson={l.id} cur={lCur(l)} opts={paid ? SEG_LESSON_PAID : SEG_LESSON} /></div>
                    ))}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </div>
    </div></div>
  );
}
