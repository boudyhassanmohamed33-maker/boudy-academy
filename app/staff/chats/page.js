import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { since, cairo } from '@/lib/util';
import AutoRefresh from '@/components/AutoRefresh';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';

const TABS = [['waiting', 'Awaiting reply'], ['open', 'Open'], ['ended', 'Closed'], ['all', 'All']];

// Each team member sees only the chats they may answer (database rule):
// admin: all; teacher: own subjects; assistant: assigned subjects (or all when none is assigned)
export default async function StaffChats({ searchParams }) {
  const { sb, profile } = await requireStaff();
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp?.tab) ? sp.tab : 'waiting';
  const admin = profile.role === 'admin';
  let q = sb.from('chats').select('id, title, status, waiting_since, last_message_at, ended_at, subject_id, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path)').limit(100);
  if (tab === 'waiting') q = q.eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since', { ascending: true });
  else if (tab === 'open') q = q.eq('status', 'open').order('last_message_at', { ascending: false });
  else if (tab === 'ended') q = q.eq('status', 'ended').order('ended_at', { ascending: false });
  else q = q.order('last_message_at', { ascending: false });
  let byName = '';
  if (admin && sp?.by) {
    const [{ data: mine }, { data: who }] = await Promise.all([
      sb.from('chat_messages').select('chat_id').eq('sender_id', sp.by).eq('from_staff', true).limit(1000),
      sb.from('profiles').select('full_name').eq('id', sp.by).maybeSingle(),
    ]);
    byName = who?.full_name || '';
    const ids = [...new Set((mine || []).map((m) => m.chat_id))];
    q = q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  }
  const { data: chats, error } = await q;
  const link = (t) => `/staff/chats?tab=${t}${sp?.by ? `&by=${sp.by}` : ''}`;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>Student chats</h2>
      {byName && <p className="okmsg">Chats answered by {byName} · <Link href={`/staff/chats?tab=${tab}`}>Clear filter</Link></p>}
      <p className="seg" style={{ display: 'inline-flex', marginBottom: 14 }}>
        {TABS.map(([v, t]) => <Link key={v} href={link(v)} className={tab === v ? "on" : ""} style={{ padding: "6px 12px", textDecoration: "none" }}>{t}</Link>)}
      </p>
      {error && <p className="err">{error.message}</p>}
      {!chats?.length && <p className="mut">{tab === 'waiting' ? 'No one is waiting for a reply.' : 'No chats here.'}</p>}
      <div className="chatlist">
        {(chats || []).map((c) => (
          <Link key={c.id} className={`chatrow ${c.status === 'open' ? '' : 'ended'}`} href={`/staff/chats/${c.id}`}>
            <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={48} />
            <span className="body"><b>{c.student?.full_name || 'Student'}</b><span className="small mut" style={{ display: 'block' }}>{c.title} · {c.subjects?.name}</span></span>
            <span className="side">
              <small className="mut">{cairo(c.last_message_at)}</small>
              {c.status !== 'open' ? <span className="tag">Closed</span>
                : c.waiting_since ? <span className="tag or">Waiting {since(c.waiting_since)}</span>
                : <span className="tag ok">Answered</span>}
            </span>
          </Link>
        ))}
      </div>
      <AutoRefresh seconds={30} />
    </div></div>
  );
}
