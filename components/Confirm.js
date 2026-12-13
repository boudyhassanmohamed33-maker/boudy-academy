'use client';
export default function ConfirmButton({ msg = 'متأكد؟ الحذف مش هيرجع.', children, className = 'btn sm del' }) {
  return <button className={className} type="submit" onClick={(e) => { if (!window.confirm(msg)) e.preventDefault(); }}>{children}</button>;
}
