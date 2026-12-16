import Avatar from './Avatar';
// The messages of one chat, like WhatsApp. side: 'student' (the student's own screen) or 'team'.
// Team replies show Boudy's avatar to students; on the admin's review (staff map given) they show the real team member.
// A reply whose team member was deleted shows "Former team member".
const when = (d, lang) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

export default function ChatThread({ messages, side, student, staff, lang = 'en' }) {
  const ar = lang === 'ar';
  if (!messages?.length) return <div className="msgs"><p className="mut small" style={{ textAlign: 'center', margin: 'auto' }}>{ar ? 'لا توجد رسائل بعد.' : 'No messages yet.'}</p></div>;
  return (
    <div className="msgs">
      {messages.map((m) => {
        const mine = side === 'team' ? m.from_staff : !m.from_staff;
        const real = staff && m.from_staff ? staff[m.sender_id] : null;
        const gone = side === 'team' && m.from_staff && !m.sender_id;
        const who = m.from_staff
          ? (real ? `${real.full_name || m.sender_name} · ${real.role === 'admin' ? (ar ? 'المدير' : 'Admin') : real.role === 'teacher' ? (ar ? 'المدرس' : 'Teacher') : real.role === 'manager' ? (ar ? 'التيم الإداري' : 'Admin team') : (ar ? 'التيم العلمي' : 'Scientific team')}`
            : gone ? `${m.sender_name ? m.sender_name + ' · ' : ''}Former team member`
            : m.sender_name ? `${m.sender_name} · ${ar ? 'فريق BoUdy' : 'BoUdy team'}` : (ar ? 'فريق BoUdy' : 'BoUdy team'))
          : (side === 'team' ? (student?.full_name || (ar ? 'طالب' : 'Student')) : (ar ? 'أنت' : 'You'));
        return (
          <div className={`bubrow ${mine ? 'me' : ''}`} key={m.id}>
            {real ? <Avatar id={m.sender_id} path={real.avatar_path} name={real.full_name} size={32} />
              : m.from_staff ? <Avatar team size={32} /> : <Avatar id={student?.id} path={student?.avatar_path} name={student?.full_name} size={32} />}
            <div className={`bub ${mine ? 'me' : 'them'} ${m.from_staff ? 'team' : ''}`}>
              <span className="who">{who}</span>
              {m.kind === 'text' && <div className="txt" dir="auto">{m.body}</div>}
              {m.kind === 'image' && <a href={`/api/file/chat/${m.id}`} target="_blank" rel="noopener"><img src={`/api/file/chat/${m.id}`} alt={ar ? 'صورة مرفقة' : 'Attached image'} loading="lazy" /></a>}
              {m.kind === 'voice' && <span className="vn"><audio controls preload="none" src={`/api/file/chat/${m.id}`} />{m.duration_sec ? <small>{dur(m.duration_sec)}</small> : null}</span>}
              <time>{when(m.created_at, ar ? 'ar' : 'en')}</time>
            </div>
          </div>
        );
      })}
    </div>
  );
}
