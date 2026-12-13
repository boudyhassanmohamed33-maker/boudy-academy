// Round profile picture. Shows the student's uploaded photo, or their initials when there is none.
export default function Avatar({ id, path, name, size = 40, team = false }) {
  const st = { width: size, height: size, fontSize: Math.round(size * 0.4) };
  if (team) return <img className="av" src="/boudy-avatar.png" alt="BoUdy Academy team" style={st} />;
  if (id && path) {
    const v = encodeURIComponent(String(path).split('/').pop() || '');
    return <img className="av" src={`/api/file/avatar/${id}?v=${v}`} alt={name || 'Student'} style={st} loading="lazy" />;
  }
  const ini = String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  return <span className="av ini" style={st} aria-hidden="true">{ini}</span>;
}
