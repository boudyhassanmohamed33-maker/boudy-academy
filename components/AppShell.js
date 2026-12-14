import Link from 'next/link';
import { cookies } from 'next/headers';
import Avatar from './Avatar';
import SideNav from './SideNav';
import ThemeToggle from './ThemeToggle';
import { signOut } from '@/app/actions/auth';
import Icon from './Icon';
import LangToggle from './LangToggle';
import MobileMenu from './MobileMenu';
import BottomTabs from './BottomTabs';
import TestBanner from './TestBanner';
import SideToggle from './SideToggle';
import PushPrompt from './PushPrompt';

const TABS = ['/dashboard', '/subjects', '/exams', '/ask', '/account'];

// Signed-in layout: side menu, account bar on top. Everyone can switch English / العربية.
// The BoUdy word goes to the home page; Boudy's photo beside it hides or shows the side menu.
// Phones: a slim top bar with a menu button; students also get a tab bar at the bottom.
export default async function AppShell({ profile, items, home, sub, me = '/account', lang = 'en', student = false, top = null, children }) {
  const ar = lang === 'ar';
  const t = (en, a) => (ar ? a : en);
  const hidden = (await cookies()).get('ba-side')?.value === 'hidden';
  const tabs = student ? items.filter((it) => TABS.includes(it.href)) : null;
  return (
    <div className={`shell${student ? ' stu' : ''}${hidden ? ' sidehid' : ''}`}>
      <aside className="side">
        <span className="logo word sidelogo">
          <Link href={home} aria-label={t('BoUdy Academy home', 'الصفحة الرئيسية')}><img className="lw" src="/logo-word-pen.png" alt="BoUdy Academy" /></Link>
          <SideToggle className="lavbtn" label={t('Hide the side menu', 'إخفاء القائمة الجانبية')}><img className="lav" src="/boudy-avatar.png" alt="" /></SideToggle>
        </span>
        <span className="mtool"><LangToggle lang={lang} /></span>
        <MobileMenu label={t('Menu', 'القائمة')} closeLabel={t('Close menu', 'إغلاق القائمة')} id="sidemenu">
          <Link href={me} className="pill mpill" aria-label={t('My profile', 'ملفي الشخصي')}>
            <Avatar id={profile.id} path={profile.avatar_path} name={profile.full_name} size={36} />
            <span><b>{profile.full_name}</b><small>{sub}</small></span>
          </Link>
          {top}
          <SideNav items={items} label={t('Main', 'القائمة الرئيسية')} />
          <div className="sfoot">
            <ThemeToggle lang={lang} />
            <form action={signOut}><button className="out" type="submit"><Icon n="out" />{t('Sign out', 'تسجيل الخروج')}</button></form>
          </div>
        </MobileMenu>
      </aside>
      <div className="smain">
        {profile.is_test && <TestBanner profile={profile} lang={lang} />}
        <div className="topbar">
          <SideToggle className="sideshow" label={t('Show the side menu', 'إظهار القائمة الجانبية')}><img src="/boudy-avatar.png" alt="" /><Icon n="task" /></SideToggle>
          <span className="tbgap" />
          <LangToggle lang={lang} />
          <Link href={me} className="pill" aria-label={t('My profile', 'ملفي الشخصي')}>
            <Avatar id={profile.id} path={profile.avatar_path} name={profile.full_name} size={40} />
            <span><b>{profile.full_name}</b><small>{sub}</small></span>
          </Link>
        </div>
        <main>{children}</main>
        <PushPrompt />
      </div>
      {tabs && <BottomTabs items={tabs} label={t('Main', 'القائمة الرئيسية')} />}
    </div>
  );
}
