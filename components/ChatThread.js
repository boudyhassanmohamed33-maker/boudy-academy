import Avatar from './Avatar';
// The messages of one chat, like WhatsApp. side: 'student' (the student's own screen) or 'team'.
// Team replies always show Boudy's avatar; the student's messages show the student's own photo.
const when = (d) => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

export default function ChatThread({ messages, side, student }) {
  if (!messages?.length) return <div className="msgs"><p className="mut small" style={{ textAlign: 'center', margin: 'auto' }}>No messages yet.</p></div>;
  return (
    <div className="msgs">
      {messages.map((m) => {
        const mine = side === 'team' ? m.from_staff : !m.from_staff;
        const who = m.from_staff ? (m.sender_name ? `${m.sender_name} · BoUdy team` : 'BoUdy team') : (side === 'team' ? (student?.full_name || 'Student') : 'You');
        return (
          <div className={`bubrow ${mine ? 'me' : ''}`} key={m.id}>
            {m.from_staff ? <Avatar team size={32} /> : <Avatar id={student?.id} path={student?.avatar_path} name={student?.full_name} size={32} />}
            <div className={`bub ${mine ? 'me' : 'them'} ${m.from_staff ? 'team' : ''}`}>
              <span className="who">{who}</span>
              {m.kind === 'text' && <div className="txt">{m.body}</div>}
              {m.kind === 'image' && <a href={`/api/file/chat/${m.id}`} target="_blank" rel="noopener"><img src={`/api/file/chat/${m.id}`} alt="Attached image" loading="lazy" /></a>}
              {m.kind === 'voice' && <span className="vn"><audio controls preload="none" src={`/api/file/chat/${m.id}`} />{m.duration_sec ? <small>{dur(m.duration_sec)}</small> : null}</span>}
              <time>{when(m.created_at)}</time>
            </div>
          </div>
        );
      })}
    </div>
  );
}
