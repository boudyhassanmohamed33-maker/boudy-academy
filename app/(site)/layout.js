import SiteHeader from '@/components/SiteHeader';
import Footer from '@/components/Footer';
import ContactButton from '@/components/ContactButton';
import AppShell from '@/components/AppShell';
import CodeWelcome from '@/components/CodeWelcome';
import StudentChatFab from '@/components/StudentChatFab';
import ProfileNudge from '@/components/ProfileNudge';
import { isMust } from '@/lib/tracks';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getMe } from '@/lib/auth';
import { getLang } from '@/lib/lang';
import { isStaff, isSales, roleLabel } from '@/lib/roles';
import { studentNav, staffNav, salesNav } from '@/lib/nav';

// Visitors get the public header; signed-in users get the side-menu layout.
// Everyone may use English or formal Arabic (right to left).
export default async function SiteLayout({ children }) {
  const { sb, profile } = await getMe();
  const lang = await getLang();
  if (profile && !profile.blocked) {
    const staff = isStaff(profile);
    if (isSales(profile)) {
      return <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}><AppShell profile={profile} items={salesNav(profile, lang)} home="/sales" sub={roleLabel(profile, lang)} me="/sales" lang={lang}>{children}</AppShell></div>;
    }
    if (staff) {
      const { data: mp } = profile.role === 'manager' ? await sb.from('manager_perms').select('perms').eq('staff_id', profile.id).maybeSingle() : { data: null };
      return <div className={lang === 'ar' ? 'arzone' : 'ltrzone'}><AppShell profile={profile} items={staffNav(profile, profile.role === 'manager' ? (mp?.perms || {}) : null, lang)} home="/staff" sub={roleLabel(profile, lang)} lang={lang}>{children}</AppShell></div>;
    }
    if (profile.role === 'student' && profile.late_hold) {
      return <AppShell profile={profile} items={[]} home="/on-hold" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>{children}</AppShell>;
    }
    if (profile.role === 'student' && profile.approval && profile.approval !== 'approved') {
      return <AppShell profile={profile} items={[]} home="/waiting" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>{children}</AppShell>;
    }
    // what the student still has to add to the profile (a note at the top on every visit until it is done)
    const missing = [];
    if (!profile.is_test) {
      if (!profile.phone) missing.push('phone');
      if (!profile.avatar_path) missing.push('photo');
      if ((!profile.guardian_phone || !profile.must_id) && profile.university_id) {
        const { data: u } = await supabaseAdmin().from('universities').select('kind, name, short').eq('id', profile.university_id).maybeSingle();
        if (!profile.guardian_phone && (u?.kind === 'school' || u?.kind === 'prep')) missing.push('guardian');
        if (!profile.must_id && u?.kind === 'uni' && isMust(u)) missing.push('mustid');
      }
    }
    return (
      <AppShell profile={profile} items={studentNav(lang)} home="/dashboard" sub={lang === 'ar' ? 'طالب' : 'Student'} lang={lang} student>
        {missing.length > 0 && <ProfileNudge missing={missing} lang={lang} />}
        {children}
        <StudentChatFab />
        {!profile.code_seen && profile.student_code && <CodeWelcome code={profile.student_code} name={profile.full_name} lang={lang} />}
      </AppShell>
    );
  }
  return (<><SiteHeader lang={lang} /><main>{children}</main><Footer lang={lang} /><ContactButton lang={lang} /></>);
}
