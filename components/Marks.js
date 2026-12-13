// Logo watermarks (same look as the prototype)
export function Wm({ style, kind = 'full' }) {
  return <i className={`wmk ${kind === 'mark' ? 'mk' : kind === 'tile' ? 'tile' : 'full'}`} style={style} aria-hidden="true" />;
}
export function Seal({ style }) {
  return <span className="seal" style={style} aria-hidden="true"><i /></span>;
}
export function Logo({ href = '/', big }) {
  return (
    <a className="logo" href={href} aria-label="BoUdy Academy">
      <img src="/logo.svg" alt="BoUdy Academy" style={big ? { height: 120 } : undefined} />
    </a>
  );
}
