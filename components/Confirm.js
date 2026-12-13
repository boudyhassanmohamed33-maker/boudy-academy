'use client';
import { useT } from './LangCtx';
export default function ConfirmButton({ msg, children, className = 'btn sm del' }) {
  const t = useT();
  const q = msg || t('Are you sure? This cannot be undone.', 'هل أنت متأكد؟ لا يمكن التراجع عن هذا.');
  return <button className={className} type="submit" onClick={(e) => { if (!window.confirm(q)) e.preventDefault(); }}>{children ?? t('Delete', 'حذف')}</button>;
}
