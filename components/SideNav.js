'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';

export default function SideNav({ items, label = 'Main' }) {
  const path = usePathname();
  // a link may carry ?query (e.g. /staff/chats?mine=1): it lights up by its path; headings ({ head }) are not links
  const links = items.filter((it) => it.href);
  const base = (h) => h.split('?')[0];
  const best = links.reduce((b, it) => ((path === base(it.href) || path.startsWith(base(it.href) + '/')) && base(it.href).length > (b ? base(b).length : 0) ? it.href : b), null);
  return (
    <nav className="snav" aria-label={label}>
      {items.map((it) => (it.head ? <span key={`h-${it.head}`} className="nhead">{it.head}</span> : (
        <Link key={it.href} href={it.href} className={it.href === best ? 'on' : ''} aria-current={it.href === best ? 'page' : undefined}>
          <Icon n={it.icon} /><span>{it.label}</span>
        </Link>
      )))}
    </nav>
  );
}
