import { requireSalesArea } from '@/lib/auth';
import { roleLabel } from '@/lib/roles';
import { staffNav, salesNav } from '@/lib/nav';
import AppShell from '@/components/AppShell';
import Heartbeat from '@/components/Heartbeat';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sales', robots: { index: false, follow: false } };

// The sales team's own area. The admin and the admin team (read only) open it from the team menu.
export default async function SalesLayout({ children }) {
  const { profile } = await requireSalesArea();
  const sales = profile.role === 'sales';
  return (
    <div lang="en" dir="ltr" className="ltrzone">
    <AppShell profile={profile} items={sales ? salesNav(profile) : staffNav(profile)} home={sales ? '/sales' : '/staff'} sub={roleLabel(profile)} me={sales ? '/sales' : undefined}>
      <Heartbeat />
      {children}
    </AppShell>
    </div>
  );
}
