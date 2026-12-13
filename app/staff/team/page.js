import Link from 'next/link';
import { requireAdminOrManager } from '@/lib/auth';
import { savePermissions } from '@/app/actions/manage';
import { fmtEGP } from '@/lib/util';
import { setStaffActive, removeStaff } from '@/app/actions/staff';
import { roleLabel } from '@/lib/roles';
import { since, cairo } from '@/lib/util';
import ConfirmButton from '@/components/Confirm';
import TeamForm from './TeamForm';
import ContactForm from './ContactForm';
import { deleteContact } from '@/app/actions/admin';

export const dynamic = 'force-dynamic';

// The admin (and the admin team, read only): who is on the team, what each one works on, and how they work
export default async function Team({ searchParams }) {
  const { sb, profile } = await requireAdminOrManager();
  const admin = profile.role === 'admin';
  const sp = await searchParams;
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const weekAgo = Date.now() - 7 * 864e5;
  const now = new Date(Date.now() + 6e4).toISOString();
  const [{ data: staff }, { data: subs }, { data: links }, { data: replies }, { data: waiting }, { data: ended }, { data: contacts }, { data: perms }, { data: s7 }, { data: s30 }, { data: ledger }] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, phone, role, staff_track, blocked, avatar_path, is_test').in('role', ['teacher', 'assistant', 'admin', 'manager', 'sales']).is('removed_at', null).order('role').order('full_name'),
    sb.from('subjects').select('id, name, universities(name, kind)').order('name'),
    sb.from('staff_subjects').select('staff_id, subject_id'),
    sb.from('chat_messages').select('sender_id, created_at').eq('from_staff', true).gte('created_at', monthAgo).order('created_at', { ascending: false }).limit(5000),
    sb.from('chats').select('id, title, waiting_since, subjects(name), student:profiles!chats_student_id_fkey(full_name)').eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since').limit(10),
    sb.from('chats').select('ended_by').eq('status', 'ended').gte('ended_at', monthAgo).limit(5000),
    sb.from('team_contacts').select('id, name, job, phone, note').order('name'),
    sb.from('staff_permissions').select('staff_id, can_upload_pdf, can_grade, can_upload_video, session_price'),
    sb.rpc('staff_stats', { p_from: new Date(weekAgo).toISOString(), p_to: now }),
    sb.rpc('staff_stats', { p_from: monthAgo, p_to: now }),
    sb.from('pay_ledger').select('staff_id, kind, amount').limit(20000),
  ]);
  const permOf = Object.fromEntries((perms || []).map((p) => [p.staff_id, p]));
  const st7 = Object.fromEntries((s7 || []).map((x) => [x.staff_id, x]));
  const st30 = Object.fromEntries((s30 || []).map((x) => [x.staff_id, x]));
  const bal = {};
  (ledger || []).forEach((l) => { bal[l.staff_id] = (bal[l.staff_id] || 0) + (['session', 'bonus'].includes(l.kind) ? 1 : -1) * Number(l.amount); });
  const hm = (m) => { m = Number(m) || 0; return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  const subjects = (subs || []).map((s) => ({ id: s.id, name: s.name, uni: s.universities?.kind === 'school' ? 'Thanaweya Amma' : s.universities?.name || '', track: s.universities?.kind === 'school' ? 'school' : 'uni' }));
  const nameOf = Object.fromEntries(subjects.map((s) => [s.id, `${s.name} (${s.uni})`]));
  const subjOf = {};
  (links || []).forEach((l) => { (subjOf[l.staff_id] ??= []).push(l.subject_id); });
  const stat = {};
  (replies || []).forEach((r) => {
    const s = (stat[r.sender_id] ??= { month: 0, week: 0, last: null });
    s.month++; if (new Date(r.created_at).getTime() >= weekAgo) s.week++; if (!s.last) s.last = r.created_at;
  });
  (ended || []).forEach((e) => { if (e.ended_by) (stat[e.ended_by] ??= { month: 0, week: 0, last: null }).ended = ((stat[e.ended_by].ended || 0) + 1); });
  const edit = sp?.edit ? (staff || []).find((x) => x.id === sp.edit && x.role !== 'admin') : null;
  return (
    <div className="band"><div className="wrap two">
      <div>
        {admin && <TeamForm subjects={subjects} edit={edit ? { ...edit, subjects: subjOf[edit.id] || [] } : null} />}
        {admin && edit && <p><Link href="/staff/team">‹ Cancel editing</Link></p>}
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <Link className="btn sm" href="/staff/pay">Assistant pay</Link>
          <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/review">Chat review</Link>
        </p>
        <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Students awaiting a reply</h3>
          {!waiting?.length ? <p className="mut">No one is waiting.</p> : (
            <div className="chatlist">
              {waiting.map((c) => (
                <Link key={c.id} className="chatrow" href={`/staff/chats/${c.id}`}>
                  <span><b>{c.title}</b><span className="small mut">{c.student?.full_name} · {c.subjects?.name}</span></span>
                  <span className="tag or">{since(c.waiting_since)}</span>
                </Link>
              ))}
            </div>
          )}
          <p className="small" style={{ marginTop: 10 }}><Link href="/staff/chats">All chats</Link></p>
        </div>
        {admin && <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>Office team phone numbers</h3>
          <p className="small mut">Only you see this list. People here do not need an account on the site.</p>
          {contacts?.length ? (
            <div className="contacts">
              {contacts.map((c) => (
                <div className="contact" key={c.id}>
                  <span><b>{c.name}</b>{c.job && <span className="small mut"> · {c.job}</span>}<br /><a href={`tel:${c.phone.replace(/\s/g, '')}`} dir="ltr">{c.phone}</a>{c.note && <span className="small mut"> · {c.note}</span>}</span>
                  <form action={deleteContact}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg={`Remove ${c.name} from the list?`}>Remove</ConfirmButton></form>
                </div>
              ))}
            </div>
          ) : <p className="mut">No numbers saved yet.</p>}
          <ContactForm />
        </div>}
      </div>
      <div>
        <h2>Team</h2>
        
        <div className="cards">
          {(staff || []).map((t) => {
            const s = stat[t.id] || {};
            const mine = subjOf[t.id] || [];
            return (
              <div className={`staffcard ${t.blocked ? 'off' : ''}`} key={t.id}>
                <div className="top">
                  <span><b>{t.full_name || t.email}</b> <span className="tag">{roleLabel(t)}</span> {t.is_test && <span className="tag test">TEST</span>} {t.blocked && <span className="tag bad">Suspended</span>}<br /><span className="small mut">{t.email}{t.phone ? <> · <a href={`tel:${t.phone}`}>{t.phone}</a></> : ' · no mobile yet'}</span></span>
                </div>
                {t.role !== 'admin' && (
                  <span className="small">{mine.length ? mine.map((id) => nameOf[id]).filter(Boolean).join(', ') : t.role === 'assistant' ? 'All courses' : 'No courses assigned'}</span>
                )}
                {['teacher', 'assistant', 'admin'].includes(t.role) ? (
                  <span className="small mut">7 days: {st7[t.id]?.replies ?? s.week ?? 0} replies · {st7[t.id]?.chats_answered ?? 0} chats answered · {st7[t.id]?.chats_ended ?? 0} closed · active {hm(st7[t.id]?.minutes)}<br />
                    30 days: {st30[t.id]?.replies ?? s.month ?? 0} replies · {st30[t.id]?.chats_answered ?? 0} chats answered · {st30[t.id]?.chats_ended ?? 0} closed · active {hm(st30[t.id]?.minutes)}{s.last ? ` · last reply ${cairo(s.last)}` : ''}</span>
                ) : (
                  <span className="small mut">Active: {hm(st7[t.id]?.minutes)} in 7 days · {hm(st30[t.id]?.minutes)} in 30 days</span>
                )}
                {t.role === 'assistant' && (
                  <span className="small">Balance <b>{fmtEGP(bal[t.id] || 0)}</b> · price per session {permOf[t.id]?.session_price != null ? fmtEGP(permOf[t.id].session_price) : 'general'} · <Link href={`/staff/pay?who=${t.id}`}>Pay</Link></span>
                )}
                {t.role === 'assistant' && (admin ? (
                  <form action={savePermissions} className="perms">
                    <input type="hidden" name="staff_id" value={t.id} />
                    <span className="small mut">Extra tasks (off until you switch them on):</span>
                    <label><input type="checkbox" name="can_upload_pdf" defaultChecked={!!permOf[t.id]?.can_upload_pdf} /> Add lecture PDFs</label>
                    <label><input type="checkbox" name="can_grade" defaultChecked={!!permOf[t.id]?.can_grade} /> Grade written answers</label>
                    <label><input type="checkbox" name="can_upload_video" defaultChecked={!!permOf[t.id]?.can_upload_video} /> Add homework solution videos</label>
                    <button className="btn sm">Save tasks</button>
                  </form>
                ) : (
                  <span className="small mut">Tasks: {[permOf[t.id]?.can_upload_pdf && 'PDFs', permOf[t.id]?.can_grade && 'grading', permOf[t.id]?.can_upload_video && 'solution videos'].filter(Boolean).join(', ') || 'chats only'}</span>
                ))}
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['teacher', 'assistant', 'admin'].includes(t.role) && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/review?who=${t.id}`}>Chats</Link>}
                  {admin && t.role !== 'admin' && <>
                    <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/team?edit=${t.id}`}>Edit</Link>
                    <form action={setStaffActive}>
                      <input type="hidden" name="id" value={t.id} /><input type="hidden" name="blocked" value={t.blocked ? 'false' : 'true'} />
                      <button className={t.blocked ? 'btn sm' : 'btn sm del'}>{t.blocked ? 'Reinstate' : 'Suspend'}</button>
                    </form>
                    <form action={removeStaff}>
                      <input type="hidden" name="id" value={t.id} />
                      <ConfirmButton msg="Remove from the team? The account becomes a regular student account.">Remove</ConfirmButton>
                    </form>
                  </>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div></div>
  );
}
