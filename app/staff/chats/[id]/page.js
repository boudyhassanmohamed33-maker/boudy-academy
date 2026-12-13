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
  const { sb, profile } = await requireStaff();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  const viewOnly = profile.role === 'manager';
  // visible only if this team member may answer this subject (database rule)
  const { data: c } = await sb.from('chats').select('id, title, status, ended_at, created_at, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, email, phone, avatar_path), ender:profiles!chats_ended_by_fkey(full_name)').eq('id', id).maybeSingle();
  if (!c) notFound();
  const [{ data: msgs }, { data: canPost }] = await Promise.all([
    sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_id, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
  ]);
  // the admin and the admin team see who really answered (photo and name) and how fast
  let staff = null, waits = [];
  if (boss) {
    const ids = [...new Set((msgs || []).filter((m) => m.from_staff && m.sender_id).map((m) => m.sender_id))];
    const [{ data: ppl }, { data: w }] = await Promise.all([
      ids.length ? sb.from('profiles').select('id, full_name, avatar_path, role').in('id', ids) : { data: [] },
      sb.from('chat_waits').select('asked_at, response_sec, late, unanswered').eq('chat_id', id).order('asked_at'),
    ]);
    staff = Object.fromEntries((ppl || []).map((p) => [p.id, p]));
    waits = w || [];
  }
  const secs = (s) => (s == null ? '' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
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
          {c.status === 'open' && !viewOnly ? (
            <form action={endChat}>
              <input type="hidden" name="chat_id" value={c.id} />
              <ConfirmButton className="btn sm" msg="Close this session? The student will keep the history but cannot write here again.">Close session</ConfirmButton>
            </form>
          ) : c.status === 'open' ? <span className="tag ok">Open</span> : <span className="tag">Closed</span>}
        </div>
        {boss && waits.length > 0 && (
          <div className="waits small">
            {waits.map((w, i) => (
              <span key={i} className={`tag ${w.unanswered ? 'bad' : w.late ? 'or' : w.response_sec != null ? 'ok' : ''}`}>
                Question {i + 1}: {w.unanswered ? 'no reply' : w.response_sec != null ? `answered in ${secs(w.response_sec)}${w.late ? ' (late)' : ''}` : `waiting since ${cairo(w.asked_at)}`}
              </span>
            ))}
          </div>
        )}
        <ChatThread messages={msgs || []} side="team" student={c.student} staff={staff} />
        {c.status !== 'open' ? (
          <div className="endnote">Session closed{c.ender?.full_name ? ` by ${c.ender.full_name}` : ''}{c.ended_at ? ` · ${cairo(c.ended_at)}` : ''}.</div>
        ) : canPost === true ? <ChatComposer chatId={c.id} /> : (
          <div className="endnote">{viewOnly ? 'View only. Replies come from the science team.' : 'You cannot reply in this chat.'}</div>
        )}
      </div>
      {c.status === 'open' && <AutoRefresh seconds={10} />}
    </div>
  );
}
