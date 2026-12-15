import { requireStaff } from '@/lib/auth';
import { roleLabel } from '@/lib/roles';
import { staffNav } from '@/lib/nav';
import AppShell from '@/components/AppShell';
import { getLang } from '@/lib/lang';
import Heartbeat from '@/components/Heartbeat';
import StaffBell from '@/components/StaffBell';
import ModeSwitch from '@/components/ModeSwitch';
import { getMode } from '@/lib/mode';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Team area', robots: { index: false, follow: false } };

// Hidden area: anyone who is not on the team gets "page not found" (checked on the server).
// Each job sees only its own links: the assistant sees the chats only.
export default async function StaffLayout({ children }) {
  const { sb, user, profile } = await requireStaff();
  const lang = await getLang();
  const { data: perms } = profile.role === 'assistant'
    ? await sb.from('staff_permissions').select('can_upload_pdf, can_grade, can_upload_video').eq('staff_id', user.id).maybeSingle()
    : profile.role === 'manager'
      ? await sb.from('manager_perms').select('perms').eq('staff_id', user.id).maybeSingle().then((r) => ({ data: r.data?.perms || {} }))
      : { data: null };
  // the admin has two modes, Management and My teaching, with a switch at the top of the menu
  const mode = profile.role === 'admin' ? await getMode() : null;
  return (
    <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}>
    <AppShell profile={profile} items={staffNav(profile, perms, lang, mode || 'manage')} home={mode === 'teach' ? '/staff/teach' : '/staff'} sub={roleLabel(profile, lang)} lang={lang}
      top={mode ? <ModeSwitch mode={mode} lang={lang} /> : null}>
      <Heartbeat />
      {['admin', 'teacher', 'assistant'].includes(profile.role) ? <StaffBell /> : profile.role === 'manager' ? <StaffBell chats={false} /> : null}
      {children}
    </AppShell>
    </div>
  );
}
