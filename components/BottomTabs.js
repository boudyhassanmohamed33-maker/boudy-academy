'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon from './Icon';

// Students on phones: the main pages as a tab bar at the bottom of the screen.
export default function BottomTabs({ items, label = 'Main' }) {
  const path = usePathname();
  const best = items.reduce((b, it) => ((path === it.href || path.startsWith(it.href + '/')) && it.href.length > (b?.length || 0) ? it.href : b), null);
  return (
    <nav className="btabs" aria-label={label}>
      {items.map((it) => (
        <Link key={it.href} href={it.href} className={it.href === best ? 'on' : ''} aria-current={it.href === best ? 'page' : undefined}>
          <Icon n={it.icon} /><span>{it.label}</span>
        </Link>
      ))}
    </nav>
  );
}
