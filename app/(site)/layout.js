import SiteHeader from '@/components/SiteHeader';
import Footer from '@/components/Footer';
import ContactButton from '@/components/ContactButton';
import AppShell from '@/components/AppShell';
import CodeWelcome from '@/components/CodeWelcome';
import StudentChatFab from '@/components/StudentChatFab';
import { getMe } from '@/lib/auth';
import { getLang } from '@/lib/lang';
import { isStaff, isSales, roleLabel } from '@/lib/roles';
import { studentNav, staffNav, salesNav } from '@/lib/nav';

// Visitors get the public header; signed-in users get the side-menu layout.
// Everyone may use English or formal Arabic (right to left).
export default async function SiteLayout({ children }) {
  const { profile } = await getMe();
  const lang = await getLang();
  if (profile && !profile.blocked) {
    const staff = isStaff(profile);
    if (isSales(profile)) {
      return <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}><AppShell profile={profile} items={salesNav(profile, lang)} home="/sales" sub={roleLabel(profile, lang)} me="/sales" lang={lang}>{children}</AppShell></div>;
    }
    if (staff) {
      return <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}><AppShell profile={profile} items={staffNav(profile, null, lang)} home="/staff" sub={roleLabel(profile, lang)} lang={lang}>{children}</AppShell></div>;
    }
    if (profile.role === 'student' && profile.approval && profile.approval !== 'approved') {
      return <AppShell profile={profile} items={[]} home="/waiting" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>{children}</AppShell>;
    }
    return (
      <AppShell profile={profile} items={studentNav(lang)} home="/dashboard" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>
        {children}
        <StudentChatFab />
        {!profile.code_seen && profile.student_code && <CodeWelcome code={profile.student_code} name={profile.full_name} lang={lang} />}
      </AppShell>
    );
  }
  return (<><SiteHeader lang={lang} /><main>{children}</main><Footer lang={lang} /><ContactButton lang={lang} /></>);
}
