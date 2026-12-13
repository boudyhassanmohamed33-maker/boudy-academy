import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import Avatar from '@/components/Avatar';
import { cairo, cairoDate, fmtEGP } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Student details' };

const GRADE = { 'Grade 1': 'Grade 1 secondary', 'Grade 2': 'Grade 2 secondary', 'Grade 3': 'Grade 3 secondary' };
const ST = { in_progress: 'In progress', submitted: 'Waiting for marking', graded: 'Marked' };

// Everything about one student on one page: opened by clicking the student's email.
// The admin and the admin team see it all; a teacher sees what belongs to their own courses.
export default async function StudentDetail({ params }) {
  const { sb, profile } = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  const { data: st } = await sb.from('profiles')
    .select('id, full_name, phone, email, blocked, removed_at, avatar_path, guardian_name, guardian_phone, school_name, grade, city, student_code, max_devices, lang, created_at, universities(name, short, kind)')
    .eq('id', id).eq('role', 'student').maybeSingle();
  if (!st || (st.removed_at && profile.role !== 'admin')) notFound();

  const [{ data: ovs }, { data: subjects }, { data: devices }, { data: fees }, { data: views }, { data: attempts }, { data: chats }] = await Promise.all([
    sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', id),
    sb.from('subjects').select('id, name').order('name'),
    boss ? sb.from('student_devices').select('id, label, first_seen, last_seen, revoked').eq('student_id', id).order('last_seen', { ascending: false }) : { data: [] },
    boss ? sb.from('student_course_payments').select('subject_id, total, paid, status, note, updated_at').eq('student_id', id) : { data: [] },
    sb.from('lesson_views').select('lesson_id, opens, plays, last_at, lessons(title, subject_id)').eq('student_id', id).order('last_at', { ascending: false }).limit(60),
    sb.from('exam_attempts').select('id, status, total, auto_score, max_score, submitted_at, late, exams(title, subjects(name))').eq('student_id', id).order('submitted_at', { ascending: false, nullsFirst: true }).limit(60),
    sb.from('chats').select('id, title, status, last_message_at, subject_id').eq('student_id', id).order('last_message_at', { ascending: false }).limit(60),
  ]);
  let lastSignIn = null;
  if (profile.role === 'admin') {
    try { const { data } = await supabaseAdmin().auth.admin.getUserById(id); lastSignIn = data?.user?.last_sign_in_at || null; } catch {}
  }
  const subName = Object.fromEntries((subjects || []).map((s) => [s.id, s.name]));
  const courseRows = (subjects || []).map((s) => {
    const sOv = (ovs || []).find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
    const opened = (ovs || []).filter((o) => o.subject_id === s.id && o.lesson_id && o.state === 'open').length;
    const fee = (fees || []).find((f) => f.subject_id === s.id);
    return { s, sOv, opened, fee };
  }).filter((r) => r.sOv || r.opened || r.fee);
  const school = st.universities?.kind === 'school';
  const Row = ({ k, v, ltr }) => (v ? <div><span className="mut">{k}</span><b dir={ltr ? 'ltr' : undefined}>{v}</b></div> : null);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1100 }}>
      <p className="small"><Link href="/staff/students">← Students</Link>{profile.role === 'admin' && <> · <Link href="/staff/accounts">Accounts</Link></>}</p>
      <div className="panel sdhead">
        <Avatar id={st.id} path={st.avatar_path} name={st.full_name} size={72} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ margin: 0 }}>{st.full_name}</h2>
          <div className="small mut" dir="ltr" style={{ textAlign: 'start' }}>{st.email}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <span className="tag">Code <code>{st.student_code}</code></span>
            {st.blocked && <span className="tag bad">Banned</span>}
            {st.removed_at && <span className="tag bad">Removed {cairoDate(st.removed_at)}</span>}
            <span className="tag">{st.lang === 'ar' ? 'Uses Arabic' : 'Uses English'}</span>
          </div>
        </div>
        {!st.removed_at && <Link className="btn sm" href={`/staff/students?s=${st.id}`}>Manage access</Link>}
      </div>

      <div className="two">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Profile</h3>
          <div className="kv">
            <Row k="Mobile" v={st.phone} ltr />
            <Row k="Track" v={school ? 'Thanaweya Amma (ثانوية عامة)' : st.universities ? `${st.universities.name}${st.universities.short ? ` (${st.universities.short})` : ''}` : 'Not set'} />
            <Row k={school ? 'Grade' : null} v={school ? (GRADE[st.grade] || st.grade) : null} />
            <Row k={school ? 'School' : 'Faculty'} v={st.school_name} />
            <Row k="City" v={st.city} />
            {school && <Row k="Parent or guardian" v={st.guardian_name} />}
            {school && <Row k="Guardian mobile" v={st.guardian_phone} ltr />}
            <Row k="Joined" v={cairo(st.created_at)} />
            {profile.role === 'admin' && <Row k="Last sign-in" v={lastSignIn ? cairo(lastSignIn) : 'Never'} />}
            {boss && <Row k="Device limit" v={String(st.max_devices ?? '')} />}
          </div>
        </div>
        {boss && (
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>Devices</h3>
            {!(devices || []).length ? <p className="mut small">No devices yet.</p> : (
              <table className="acct"><thead><tr><th>Device</th><th>First seen</th><th>Last seen</th><th></th></tr></thead><tbody>
                {devices.map((d) => <tr key={d.id}><td>{d.label || 'Device'}</td><td>{cairoDate(d.first_seen)}</td><td>{cairo(d.last_seen)}</td><td>{d.revoked ? <span className="tag bad">Removed</span> : <span className="tag ok">Active</span>}</td></tr>)}
              </tbody></table>
            )}
          </div>
        )}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Courses, access and fees</h3>
        {!courseRows.length ? <p className="mut small">No course has been opened for this student yet.</p> : (
          <table className="acct"><thead><tr><th>Course</th><th>Access</th>{boss && <th>Fees</th>}</tr></thead><tbody>
            {courseRows.map(({ s, sOv, opened, fee }) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{sOv === 'all' ? <span className="tag ok">All lessons</span> : sOv === 'open' ? <span className="tag ok">Open · {opened} lessons</span> : sOv === 'locked' ? <span className="tag bad">Locked</span> : <span className="tag">Locked</span>}</td>
                {boss && <td>{fee ? <>Paid <b>{fmtEGP(fee.paid)}</b> of {fmtEGP(fee.total)}{Number(fee.total) - Number(fee.paid) > 0 ? <> · <span className="tag or">Remaining {fmtEGP(Number(fee.total) - Number(fee.paid))}</span></> : <> · <span className="tag ok">Paid in full</span></>}{fee.note ? <div className="small mut">{fee.note}</div> : null}</> : <span className="mut">—</span>}</td>}
              </tr>
            ))}
          </tbody></table>
        )}
      </div>

      <div className="two" style={{ marginTop: 16 }}>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Watch history</h3>
          {!(views || []).length ? <p className="mut small">No lessons watched yet.</p> : (
            <table className="acct"><thead><tr><th>Lesson</th><th>Opened</th><th>Played</th><th>Last</th></tr></thead><tbody>
              {views.map((v) => <tr key={v.lesson_id}><td>{v.lessons?.title}<div className="small mut">{subName[v.lessons?.subject_id] || ''}</div></td><td>{v.opens}</td><td>{v.plays}</td><td>{cairo(v.last_at)}</td></tr>)}
            </tbody></table>
          )}
        </div>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>Exam results</h3>
          {!(attempts || []).length ? <p className="mut small">No exams taken yet.</p> : (
            <table className="acct"><thead><tr><th>Exam</th><th>Result</th><th>Date</th></tr></thead><tbody>
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td>{a.exams?.title}<div className="small mut">{a.exams?.subjects?.name}</div></td>
                  <td>{a.status === 'graded' ? <b>{a.total ?? a.auto_score} / {a.max_score}</b> : <span className="tag">{ST[a.status] || a.status}</span>}{a.late && <span className="tag or">Late</span>}{a.status !== 'in_progress' && <> <Link className="small" href={`/staff/exams/attempt/${a.id}`}>Open</Link></>}</td>
                  <td>{a.submitted_at ? cairo(a.submitted_at) : '—'}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>Chats</h3>
        {!(chats || []).length ? <p className="mut small">No chats yet.</p> : (
          <table className="acct"><thead><tr><th>Title</th><th>Course</th><th>Status</th><th>Last message</th></tr></thead><tbody>
            {chats.map((c) => <tr key={c.id}><td><Link href={`/staff/chats/${c.id}`}>{c.title}</Link></td><td>{subName[c.subject_id] || ''}</td><td>{c.status === 'open' ? <span className="tag ok">Open</span> : <span className="tag">Ended</span>}</td><td>{cairo(c.last_message_at)}</td></tr>)}
          </tbody></table>
        )}
      </div>
    </div></div>
  );
}
