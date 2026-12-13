import { requireStaff } from '@/lib/auth';
import { roleLabel } from '@/lib/roles';
import { staffNav } from '@/lib/nav';
import AppShell from '@/components/AppShell';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Team area', robots: { index: false, follow: false } };

// Hidden area: anyone who is not on the team gets "page not found" (checked on the server).
// Each job sees only its own links: the assistant sees the chats only.
export default async function StaffLayout({ children }) {
  const { profile } = await requireStaff();
  return (
    <AppShell profile={profile} items={staffNav(profile)} home="/staff" sub={roleLabel(profile)}>
      {children}
    </AppShell>
  );
}
