import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isStaff } from '@/lib/roles';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { Logo } from '@/components/Marks';
import LoginForms from './LoginForms';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }) {
  const { user, profile } = await getMe();
  if (user) redirect(isStaff(profile) ? '/staff' : '/dashboard');
  const sp = await searchParams;
  // university names only, for the sign-up form (visitors cannot read the table themselves)
  const { data: unis } = await supabaseAdmin().from('universities').select('id, name, short').eq('kind', 'uni').order('name');
  return (
    <div className="band authwrap" style={{ background: 'var(--soft)' }}>
      <div className="wrap auth">
        <Logo href="/" />
        {sp?.e === 'link' && <p className="err" style={{ marginTop: 12 }}>This link has expired or has already been used.</p>}
        <LoginForms startTab={sp?.tab} startTrack={sp?.track} unis={unis || []} />
      </div>
    </div>
  );
}
