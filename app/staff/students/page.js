import Link from 'next/link';
import { requireViewer } from '@/lib/auth';
import { saveFees, setDeviceLimit, removeDevice } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import { cairo, fmtEGP } from '@/lib/util';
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
  const { sb, user, profile } = await requireViewer();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  const mgr = profile.role === 'manager';
  const sp = await searchParams;
  const paid = paymentsEnabled();
  let mq = sb.from('subjects').select('id, name, lessons(id, title, position)').order('name');
  mq = await scopeSubjects(mq, sb, user, profile);
  const { data: mySubjects } = await mq;
  const term = String(sp?.q || '').trim().replace(/[%,()]/g, '');
  let q = sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, avatar_path, student_code, is_test, universities(name)').eq('role', 'student').is('removed_at', null).order('created_at', { ascending: false }).limit(40);
  if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,student_code.ilike.%${term}%`);
  const { data: students } = await q;

  let detail = null;
  if (sp?.s) {
    const { data: st } = await sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, avatar_path, guardian_name, guardian_phone, school_name, grade, city, student_code, max_devices, universities(name, kind)').eq('id', sp.s).eq('role', 'student').is('removed_at', null).maybeSingle();
    if (st) {
      let sq = sb.from('subjects').select('id, name, lessons(id, title, position, free_preview)').order('name');
      sq = await scopeSubjects(sq, sb, user, profile);
      const [{ data: subjects }, { data: ovs }, { data: subsc }, { data: devices }, { data: fees }, { data: views }, { data: reqs }] = await Promise.all([
        sq,
        sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', st.id),
        sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', st.id).gte('ends_at', new Date().toISOString()),
        boss ? sb.from('student_devices').select('id, label, first_seen, last_seen, revoked').eq('student_id', st.id).order('last_seen', { ascending: false }) : { data: [] },
        boss ? sb.from('student_course_payments').select('subject_id, total, paid, status, note, updated_at').eq('student_id', st.id) : { data: [] },
        sb.from('lesson_views').select('lesson_id, opens, plays, last_at, lessons(title, subject_id)').eq('student_id', st.id).order('last_at', { ascending: false }).limit(40),
        boss ? sb.from('change_requests').select('id, summary, created_at').eq('status', 'pending').contains('payload', { student_id: [st.id] }).order('created_at') : { data: [] },
      ]);
      detail = { st, subjects: subjects || [], ovs: ovs || [], subsc: subsc || [], devices: devices || [], fees: fees || [], views: views || [], reqs: reqs || [] };
    }
  }

  return (
    <div className="band"><div className="wrap two">
      <div>
        <h2>Students</h2>
        {mgr && <p className="okmsg small">You can look at everything. Any change you make is sent to the admin for approval.</p>}
        <EmailAccess subjects={mySubjects || []} />
        <form className="row2" style={{ marginBottom: 14 }}>
          <input type="text" name="q" defaultValue={term} placeholder="Search by name, email, mobile or code" />
          <button className="btn sm dark">Search</button>
        </form>
        <div className="cards">
          {(students || []).map((s) => (
            <div className={`stu ${s.blocked ? 'off' : ''}`} key={s.id}>
              <div className="top">
                <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={s.id} path={s.avatar_path} name={s.full_name} size={40} /><span><b>{s.full_name}</b> <Link className="small" href={`/staff/students/${s.id}`} dir="ltr">{s.email}</Link><br /><span className="small mut">{s.phone}</span> · <span className="small mut">{s.universities?.name || 'No track'}</span>{s.student_code && <> · <code className="small">{s.student_code}</code></>}</span></span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {s.is_test && <span className="tag test">TEST</span>}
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
              <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Avatar id={detail.st.id} path={detail.st.avatar_path} name={detail.st.full_name} size={56} /><span><h3 style={{ margin: 0 }}>{detail.st.full_name}</h3><span className="small mut"><Link href={`/staff/students/${detail.st.id}`} dir="ltr">{detail.st.email}</Link> · {detail.st.phone}</span><br /><span className="small">Student code <code>{detail.st.student_code}</code></span></span></span>
              {boss ? (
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
            {detail.reqs.length > 0 && (
              <div className="box" style={{ marginTop: 14 }}>
                <b>Waiting for the admin&apos;s approval</b>
                <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>{detail.reqs.map((r) => <li key={r.id}>{r.summary}</li>)}</ul>
              </div>
            )}
            {boss && (
              <details className="box" style={{ marginTop: 14 }}>
                <summary>Fees {detail.fees.length ? <span className="tag">{detail.fees.filter((f) => f.status === 'paid').length} of {detail.fees.length} paid in full</span> : null}</summary>
                <div className="acc">
                  <p className="small mut" style={{ marginTop: 0 }}>Amounts are only a record for you. The site takes no money. The student sees &quot;Paid in full&quot; or the amount left.</p>
                  {detail.fees.map((f) => {
                    const s = detail.subjects.find((x) => x.id === f.subject_id);
                    return (
                      <div className="lrow" key={f.subject_id}><span>{s?.name || 'Course'}</span>
                        <span className={`tag ${f.status === 'paid' ? 'ok' : f.status === 'partial' ? 'or' : 'bad'}`}>
                          {f.status === 'paid' ? 'Paid in full' : `Paid ${fmtEGP(f.paid)} of ${fmtEGP(f.total)} · ${fmtEGP(Math.max(0, f.total - f.paid))} left`}</span></div>
                    );
                  })}
                  <ActForm action={saveFees} submit={mgr ? 'Ask the admin' : 'Save fees'}>
                    <input type="hidden" name="student_id" value={detail.st.id} />
                    <label className="f">Course<select name="subject_id" required defaultValue="">
                      <option value="" disabled>Choose a course</option>
                      {detail.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select></label>
                    <div className="row2">
                      <label className="f">Course fee (EGP)<input name="total" inputMode="decimal" required /></label>
                      <label className="f">Paid so far (EGP)<input name="paid" inputMode="decimal" required /></label>
                    </div>
                    <label className="f">Note <small>Optional</small><input name="note" maxLength={200} /></label>
                  </ActForm>
                </div>
              </details>
            )}
            {boss && (
              <details className="box" style={{ marginTop: 14 }}>
                <summary>Devices <span className="tag">{detail.devices.filter((d) => !d.revoked).length} of {detail.st.max_devices}</span></summary>
                <div className="acc">
                  {!detail.devices.length && <p className="small mut">No device yet. A device is added the first time the student opens a course page.</p>}
                  {detail.devices.map((d) => (
                    <div className="lrow" key={d.id}>
                      <span>{d.label || 'Device'} <span className="small mut">· first {cairo(d.first_seen)} · last {cairo(d.last_seen)}</span> {d.revoked && <span className="tag bad">Removed</span>}</span>
                      <span style={{ display: 'flex', gap: 6 }}>
                        {!d.revoked && (
                          <form action={removeDevice}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={detail.st.id} />
                            <ConfirmButton msg="Sign this device out and keep it out?">Remove</ConfirmButton></form>
                        )}
                        <form action={removeDevice}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={detail.st.id} /><input type="hidden" name="mode" value="forget" />
                          <ConfirmButton className="btn sm ghost" msg="Delete this device from the list? It may sign in again if there is room.">Forget</ConfirmButton></form>
                      </span>
                    </div>
                  ))}
                  <form action={setDeviceLimit} className="inline-f" style={{ marginTop: 10 }}>
                    <input type="hidden" name="student_id" value={detail.st.id} />
                    <label className="f" style={{ margin: 0 }}>Devices allowed<input name="max_devices" type="number" min={1} max={10} defaultValue={detail.st.max_devices} style={{ width: 90 }} /></label>
                    <button className="btn sm">{mgr ? 'Ask the admin' : 'Save'}</button>
                  </form>
                </div>
              </details>
            )}
            <details className="box" style={{ marginTop: 14 }}>
              <summary>Lessons watched <span className="tag">{detail.views.length}</span></summary>
              <div className="acc">
                {!detail.views.length && <p className="small mut">No lesson opened yet.</p>}
                {detail.views.map((v) => (
                  <div className="lrow" key={v.lesson_id}><span>{v.lessons?.title || 'Lesson'}</span>
                    <span className="small mut">opened {v.opens}× · played {v.plays}× · last {cairo(v.last_at)}</span></div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </div></div>
  );
}
