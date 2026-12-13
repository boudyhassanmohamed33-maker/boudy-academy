import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { since, cairo } from '@/lib/util';
import AutoRefresh from '@/components/AutoRefresh';

export const dynamic = 'force-dynamic';

const TABS = [['waiting', 'مستني رد'], ['open', 'مفتوحة'], ['ended', 'خلصت'], ['all', 'الكل']];

// Each team member sees only the chats they may answer (database rule):
// admin: all; teacher: own subjects; assistant: assigned subjects (or all when none is assigned)
export default async function StaffChats({ searchParams }) {
  const { sb, profile } = await requireStaff();
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp?.tab) ? sp.tab : 'waiting';
  const admin = profile.role === 'admin';
  let q = sb.from('chats').select('id, title, status, waiting_since, last_message_at, ended_at, subject_id, subjects(name), student:profiles!chats_student_id_fkey(full_name)').limit(100);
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
      <h2>شات الطلبة</h2>
      {byName && <p className="okmsg">الشاتات اللي ردّ فيها {byName} · <Link href={`/staff/chats?tab=${tab}`}>شيل الفلتر</Link></p>}
      <p className="seg" style={{ display: 'inline-flex', marginBottom: 14 }}>
        {TABS.map(([v, t]) => <Link key={v} href={link(v)} className={tab === v ? "on" : ""} style={{ padding: "6px 12px", textDecoration: "none" }}>{t}</Link>)}
      </p>
      {error && <p className="err">{error.message}</p>}
      {!chats?.length && <p className="mut">{tab === 'waiting' ? 'مفيش حد مستني رد 👌' : 'مفيش شاتات هنا.'}</p>}
      <div className="chatlist">
        {(chats || []).map((c) => (
          <Link key={c.id} className={`chatrow ${c.status === 'open' ? '' : 'ended'}`} href={`/staff/chats/${c.id}`}>
            <span><b>{c.title}</b><span className="small mut">{c.student?.full_name || 'طالب'} · {c.subjects?.name} · آخر رسالة {cairo(c.last_message_at)}</span></span>
            {c.status !== 'open' ? <span className="tag">خلصت</span>
              : c.waiting_since ? <span className="tag or">مستني من {since(c.waiting_since)}</span>
              : <span className="tag ok">اتردّ عليه</span>}
          </Link>
        ))}
      </div>
      <AutoRefresh seconds={30} />
    </div></div>
  );
}
