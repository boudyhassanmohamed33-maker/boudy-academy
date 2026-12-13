// The messages of one chat, like WhatsApp. side: 'student' (the student's own screen) or 'team'.
const when = (d) => new Date(d).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

export default function ChatThread({ messages, side, studentName }) {
  if (!messages?.length) return <p className="mut small" style={{ textAlign: 'center' }}>ابدأ واكتب سؤالك، أو ابعت صورة أو فويس.</p>;
  return (
    <div className="msgs">
      {messages.map((m) => {
        const mine = side === 'team' ? m.from_staff : !m.from_staff;
        const who = m.from_staff ? (m.sender_name || 'فريق BoUdy') : (side === 'team' ? (studentName || 'الطالب') : 'إنت');
        return (
          <div className={`bub ${mine ? 'me' : 'them'} ${m.from_staff ? 'team' : ''}`} key={m.id}>
            <span className="who">{who}</span>
            {m.kind === 'text' && <div className="txt">{m.body}</div>}
            {m.kind === 'image' && <a href={`/api/file/chat/${m.id}`} target="_blank" rel="noopener"><img src={`/api/file/chat/${m.id}`} alt="صورة" loading="lazy" /></a>}
            {m.kind === 'voice' && <span className="vn"><audio controls preload="none" src={`/api/file/chat/${m.id}`} />{m.duration_sec ? <small>{dur(m.duration_sec)}</small> : null}</span>}
            <time>{when(m.created_at)}</time>
          </div>
        );
      })}
    </div>
  );
}
