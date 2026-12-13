import Link from 'next/link';
import { requireAdminOrManager } from '@/lib/auth';
import Avatar from '@/components/Avatar';
import { cairo } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Chat review' };

const secs = (s) => (s == null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);

// The admin (and the admin team, read only) reviews each assistant's chats:
// the assistant's photo and the student's photo side by side, with reply times.
export default async function Review({ searchParams }) {
  const { sb } = await requireAdminOrManager();
  const sp = await searchParams;
  const { data: team } = await sb.from('profiles').select('id, full_name, email, avatar_path, role').in('role', ['assistant', 'teacher']).is('removed_at', null).eq('is_test', false).order('role').order('full_name');
  const who = (team || []).find((t) => t.id === sp?.who) || (team || [])[0] || null;
  let rows = [];
  if (who) {
    const { data: mine } = await sb.from('chat_messages').select('chat_id').eq('sender_id', who.id).eq('from_staff', true).order('created_at', { ascending: false }).limit(2000);
    const ids = [...new Set((mine || []).map((m) => m.chat_id))].slice(0, 60);
    if (ids.length) {
      const [{ data: chats }, { data: waits }] = await Promise.all([
        sb.from('chats').select('id, title, status, last_message_at, ended_by, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path, student_code)').in('id', ids).order('last_message_at', { ascending: false }),
        sb.from('chat_waits').select('chat_id, answered_by, response_sec, late, unanswered').in('chat_id', ids),
      ]);
      rows = (chats || []).map((c) => {
        const w = (waits || []).filter((x) => x.chat_id === c.id);
        const by = w.filter((x) => x.answered_by === who.id);
        const avg = by.length ? Math.round(by.reduce((a, x) => a + (x.response_sec || 0), 0) / by.length) : null;
        return { ...c, answers: by.length, late: by.filter((x) => x.late).length, missed: w.filter((x) => x.unanswered).length, avg };
      });
    }
  }
  return (
    <div className="band"><div className="wrap two">
      <div>
        <h2>Chat review</h2>
        <div className="chatlist">
          {(team || []).map((t) => (
            <Link key={t.id} className={`chatrow ${who?.id === t.id ? 'on' : ''}`} href={`/staff/review?who=${t.id}`}>
              <Avatar id={t.id} path={t.avatar_path} name={t.full_name} size={40} />
              <span className="body"><b>{t.full_name || t.email}</b><span className="small mut" style={{ display: 'block' }}>{t.role === 'assistant' ? 'Science assistant' : 'Teacher'}</span></span>
            </Link>
          ))}
          {!team?.length && <p className="mut">No science team yet.</p>}
        </div>
      </div>
      <div>
        {!who ? <p className="panel mut">Select a team member.</p> : (
          <>
            <p className="small mut">{rows.length ? `Latest ${rows.length} chats ${who.full_name} replied in.` : `${who.full_name} has not replied in any chat yet.`}</p>
            <div className="chatlist">
              {rows.map((c) => (
                <Link key={c.id} className="chatrow review" href={`/staff/chats/${c.id}`}>
                  <span className="pair">
                    <Avatar id={who.id} path={who.avatar_path} name={who.full_name} size={44} />
                    <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={44} />
                  </span>
                  <span className="body">
                    <b>{who.full_name?.split(' ')[0]} ↔ {c.student?.full_name || 'Student'}</b>
                    <span className="small mut" style={{ display: 'block' }}>{c.title} · {c.subjects?.name}{c.student?.student_code ? ` · ${c.student.student_code}` : ''}</span>
                    <span className="small" style={{ display: 'block' }}>Answers {c.answers} · average {secs(c.avg)}{c.late ? ` · ${c.late} late` : ''}{c.missed ? ` · ${c.missed} without reply` : ''}</span>
                  </span>
                  <span className="side">
                    <small className="mut">{cairo(c.last_message_at)}</small>
                    {c.status === 'open' ? <span className="tag ok">Open</span> : <span className="tag">Closed</span>}
                    {c.late || c.missed ? <span className="tag bad">Late</span> : null}
                  </span>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </div></div>
  );
}
