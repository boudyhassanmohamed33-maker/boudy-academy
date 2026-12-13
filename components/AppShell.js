import Link from 'next/link';
import { Logo } from './Marks';
import Avatar from './Avatar';
import SideNav from './SideNav';
import ThemeToggle from './ThemeToggle';
import { signOut } from '@/app/actions/auth';
import Icon from './Icon';

// Signed-in layout: side menu on the left, account bar on the top right.
export default function AppShell({ profile, items, home, sub, me = '/account', children }) {
  return (
    <div className="shell">
      <aside className="side">
        <Logo href={home} />
        <SideNav items={items} />
        <div className="sfoot">
          <ThemeToggle />
          <form action={signOut}><button className="out" type="submit"><Icon n="out" />Sign out</button></form>
        </div>
      </aside>
      <div className="smain">
        <div className="topbar">
          <Link href={me} className="pill" aria-label="My profile">
            <Avatar id={profile.id} path={profile.avatar_path} name={profile.full_name} size={40} />
            <span><b>{profile.full_name}</b><small>{sub}</small></span>
          </Link>
        </div>
        <main>{children}</main>
      </div>
    </div>
  );
}
