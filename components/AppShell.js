import Link from 'next/link';
import { Logo } from './Marks';
import Avatar from './Avatar';
import SideNav from './SideNav';
import ThemeToggle from './ThemeToggle';
import { signOut } from '@/app/actions/auth';
import Icon from './Icon';
import LangToggle from './LangToggle';
import MobileMenu from './MobileMenu';
import BottomTabs from './BottomTabs';
import TestBanner from './TestBanner';

const TABS = ['/dashboard', '/subjects', '/exams', '/ask', '/account'];

// Signed-in layout: side menu on the left, account bar on the top right.
// Phones: a slim top bar with a menu button; students also get a tab bar at the bottom.
export default function AppShell({ profile, items, home, sub, me = '/account', lang = 'en', student = false, children }) {
  const ar = student && lang === 'ar';
  const tabs = student ? items.filter((it) => TABS.includes(it.href)) : null;
  return (
    <div className={`shell${student ? ' stu' : ''}`}>
      <aside className="side">
        <Logo href={home} />
        {student && <span className="mtool"><LangToggle lang={lang} /></span>}
        <MobileMenu label={ar ? 'القائمة' : 'Menu'} closeLabel={ar ? 'إغلاق القائمة' : 'Close menu'} id="sidemenu">
          <Link href={me} className="pill mpill" aria-label={ar ? 'ملفي الشخصي' : 'My profile'}>
            <Avatar id={profile.id} path={profile.avatar_path} name={profile.full_name} size={36} />
            <span><b>{profile.full_name}</b><small>{sub}</small></span>
          </Link>
          <SideNav items={items} />
          <div className="sfoot">
            <ThemeToggle lang={student ? lang : 'en'} />
            <form action={signOut}><button className="out" type="submit"><Icon n="out" />{ar ? 'تسجيل الخروج' : 'Sign out'}</button></form>
          </div>
        </MobileMenu>
      </aside>
      <div className="smain">
        {profile.is_test && <TestBanner profile={profile} />}
        <div className="topbar">
          {student && <LangToggle lang={lang} />}
          <Link href={me} className="pill" aria-label={ar ? 'ملفي الشخصي' : 'My profile'}>
            <Avatar id={profile.id} path={profile.avatar_path} name={profile.full_name} size={40} />
            <span><b>{profile.full_name}</b><small>{sub}</small></span>
          </Link>
        </div>
        <main>{children}</main>
      </div>
      {tabs && <BottomTabs items={tabs} label={ar ? 'القائمة الرئيسية' : 'Main'} />}
    </div>
  );
}
