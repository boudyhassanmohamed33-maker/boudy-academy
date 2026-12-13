import SiteHeader from '@/components/SiteHeader';
import Footer from '@/components/Footer';
import ContactButton from '@/components/ContactButton';
import AppShell from '@/components/AppShell';
import CodeWelcome from '@/components/CodeWelcome';
import { getMe } from '@/lib/auth';
import { getLang } from '@/lib/lang';
import { isStaff, isSales, roleLabel } from '@/lib/roles';
import { studentNav, staffNav, salesNav } from '@/lib/nav';

// Visitors get the public header; signed-in users get the side-menu layout.
// Students may use English or Arabic; staff screens stay in English.
export default async function SiteLayout({ children }) {
  const { profile } = await getMe();
  const lang = await getLang();
  if (profile && !profile.blocked) {
    const staff = isStaff(profile);
    if (isSales(profile)) {
      return <div lang="en" dir="ltr" className="ltrzone"><AppShell profile={profile} items={salesNav(profile)} home="/sales" sub={roleLabel(profile)} me="/sales">{children}</AppShell></div>;
    }
    if (staff) {
      return <div lang="en" dir="ltr" className="ltrzone"><AppShell profile={profile} items={staffNav(profile)} home="/staff" sub={roleLabel(profile)}>{children}</AppShell></div>;
    }
    return (
      <AppShell profile={profile} items={studentNav(lang)} home="/dashboard" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>
        {children}
        {!profile.code_seen && profile.student_code && <CodeWelcome code={profile.student_code} name={profile.full_name} lang={lang} />}
      </AppShell>
    );
  }
  return (<><SiteHeader lang={lang} /><main>{children}</main><Footer lang={lang} /><ContactButton lang={lang} /></>);
}
