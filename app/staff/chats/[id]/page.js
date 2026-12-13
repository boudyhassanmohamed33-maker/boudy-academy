import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { endChat } from '@/app/actions/chat';
import ChatThread from '@/components/ChatThread';
import ChatComposer from '@/components/ChatComposer';
import AutoRefresh from '@/components/AutoRefresh';
import ConfirmButton from '@/components/Confirm';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';

export default async function StaffChat({ params }) {
  const { id } = await params;
  const { sb } = await requireStaff();
  // visible only if this team member may answer this subject (database rule)
  const { data: c } = await sb.from('chats').select('id, title, status, ended_at, created_at, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, email, phone, avatar_path), ender:profiles!chats_ended_by_fkey(full_name)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const [{ data: msgs }, { data: canPost }] = await Promise.all([
    sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
  ]);
  return (
    <div className="band">
      <Link className="back" href="/staff/chats" style={{ color: 'var(--mut)', display: 'block', maxWidth: 760, margin: '0 auto 8px' }}>‹ Student chats</Link>
      <div className="chatwin">
        <div className="chathead">
          <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={44} />
            <span>
              <h2>{c.student?.full_name || 'Student'}</h2>
              <span className="small" style={{ opacity: 0.85 }}>{c.title} · {c.subjects?.name} · {c.student?.email}</span>
            </span>
          </span>
          {c.status === 'open' ? (
            <form action={endChat}>
              <input type="hidden" name="chat_id" value={c.id} />
              <ConfirmButton className="btn sm" msg="Close this session? The student will keep the history but cannot write here again.">Close session</ConfirmButton>
            </form>
          ) : <span className="tag">Closed</span>}
        </div>
        <ChatThread messages={msgs || []} side="team" student={c.student} />
        {c.status !== 'open' ? (
          <div className="endnote">Session closed{c.ender?.full_name ? ` by ${c.ender.full_name}` : ''}{c.ended_at ? ` · ${cairo(c.ended_at)}` : ''}.</div>
        ) : canPost === true ? <ChatComposer chatId={c.id} /> : (
          <div className="endnote">You cannot reply in this chat.</div>
        )}
      </div>
      {c.status === 'open' && <AutoRefresh seconds={10} />}
    </div>
  );
}
