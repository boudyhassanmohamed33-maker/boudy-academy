import SiteHeader from '@/components/SiteHeader';
import Footer from '@/components/Footer';
import AppShell from '@/components/AppShell';
import { getMe } from '@/lib/auth';
import { isStaff, roleLabel } from '@/lib/roles';
import { studentNav, staffNav } from '@/lib/nav';

// Visitors get the public header; signed-in users get the side-menu layout.
export default async function SiteLayout({ children }) {
  const { profile } = await getMe();
  if (profile && !profile.blocked) {
    const staff = isStaff(profile);
    return (
      <AppShell profile={profile} items={staff ? staffNav(profile) : studentNav()} home={staff ? '/staff' : '/dashboard'} sub={staff ? roleLabel(profile) : 'Student'}>
        {children}
      </AppShell>
    );
  }
  return (<><SiteHeader /><main>{children}</main><Footer /></>);
}
