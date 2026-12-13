'use client';
export default function ConfirmButton({ msg = 'Are you sure? This cannot be undone.', children, className = 'btn sm del' }) {
  return <button className={className} type="submit" onClick={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}>{children}</button>;
}
