// Logo watermarks and the BoUdy logo (with Boudy's avatar inside the U)
export function Wm({ style, kind = 'full' }) {
  return <i className={`wmk ${kind === 'mark' ? 'mk' : kind === 'tile' ? 'tile' : 'full'}`} style={style} aria-hidden="true" />;
}
export function Seal({ style }) {
  return <span className="seal" style={style} aria-hidden="true"><i /></span>;
}
// kind="word": the BoUdy ACADEMY word only (header); kind="full": with the book and symbols
export function Logo({ href = '/', kind = 'word', className = '' }) {
  const src = kind === 'full' ? '/logo-avatar.png' : '/logo-word.png';
  const img = <img src={src} alt="BoUdy Academy" />;
  if (!href) return <span className={`logo ${kind} ${className}`}>{img}</span>;
  return <a className={`logo ${kind} ${className}`} href={href} aria-label="BoUdy Academy home">{img}</a>;
}
// Boudy's avatar: used for every reply from the team
export const TEAM_AVATAR = '/boudy-avatar.png';
