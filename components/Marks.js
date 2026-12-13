// Logo watermarks and the BoUdy logo (with Boudy's avatar inside the U)
export function Wm({ style, kind = 'full' }) {
  return <i className={`wmk ${kind === 'mark' ? 'mk' : kind === 'tile' ? 'tile' : 'full'}`} style={style} aria-hidden="true" />;
}
export function Seal({ style }) {
  return <span className="seal" style={style} aria-hidden="true"><i /></span>;
}
// kind="word": the BoUdy ACADEMY word with Boudy's photo beside it (headers);
// kind="full": the full logo with the book and symbols (avatar inside the U)
export function Logo({ href = '/', kind = 'word', className = '' }) {
  const inner = kind === 'full'
    ? <img src="/logo-avatar.png" alt="BoUdy Academy" />
    : <><img className="lw" src="/logo-word-pen.png" alt="BoUdy Academy" /><img className="lav" src="/boudy-avatar.png" alt="" /></>;
  if (!href) return <span className={`logo ${kind} ${className}`}>{inner}</span>;
  return <a className={`logo ${kind} ${className}`} href={href} aria-label="BoUdy Academy home">{inner}</a>;
}
// Boudy's avatar: used for every reply from the team
export const TEAM_AVATAR = '/boudy-avatar.png';
