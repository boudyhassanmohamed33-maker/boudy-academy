import { requireSalesArea } from '@/lib/auth';
import { roleLabel } from '@/lib/roles';
import { staffNav, salesNav } from '@/lib/nav';
import AppShell from '@/components/AppShell';
import { getLang } from '@/lib/lang';
import Heartbeat from '@/components/Heartbeat';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sales', robots: { index: false, follow: false } };

// The sales team's own area. The admin and the admin team (read only) open it from the team menu.
export default async function SalesLayout({ children }) {
  const { profile } = await requireSalesArea();
  const sales = profile.role === 'sales';
  const lang = await getLang();
  return (
    <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}>
    <AppShell profile={profile} items={sales ? salesNav(profile, lang) : staffNav(profile, null, lang)} home={sales ? '/sales' : '/staff'} sub={roleLabel(profile, lang)} me={sales ? '/sales' : undefined} lang={lang}>
      <Heartbeat />
      {children}
    </AppShell>
    </div>
  );
}
