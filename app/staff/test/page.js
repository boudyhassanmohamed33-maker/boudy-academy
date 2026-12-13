import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createTestAccount, deleteTestAccount, switchToTest, resetTestWelcome } from '@/app/actions/testmode';
import Icon from '@/components/Icon';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Test mode' };

const KINDS = [
  { k: 'student', role: 'student', icon: 'user', title: 'Test student', text: 'See exactly what a student sees. Give it access to a course, then switch and check what opens.' },
  { k: 'assistant', role: 'assistant', icon: 'chat', title: 'Test scientific assistant', text: 'Answers chats, grades and uploads. It starts with every course and every switch on; change them on the Team page.' },
  { k: 'manager', role: 'manager', icon: 'team', title: 'Test admin team', text: 'Sees everything; every change becomes a request for your approval.' },
  { k: 'sales', role: 'sales', icon: 'megaphone', title: 'Test sales', text: 'The sales area and visitor questions.' },
];

// Admin only: real test accounts, one per role, that never count in stats, pay, alerts or lists.
export default async function TestMode({ searchParams }) {
  const { user } = await requireAdmin();
  const sp = await searchParams;
  const { data } = await supabaseAdmin().from('profiles').select('id, role, full_name, student_code, code_seen, created_at').eq('is_test', true).eq('test_owner', user.id);
  const byRole = Object.fromEntries((data || []).map((p) => [p.role, p]));
  return (
    <div className="wrap" style={{ padding: '24px 0 60px' }}>
      <h1 style={{ marginBottom: 6 }}>Test mode</h1>
      <p className="mut" style={{ maxWidth: 720 }}>Switch into a test account to see the site as that person. A bar at the top of every page shows that you are in test mode, with a <b>Back to admin</b> button. Test accounts never appear in stats, pay, alerts or the student and team counts, and their passwords are random and never shown.</p>
      {sp?.e && <p className="err" role="alert">The switch did not work. Please try again, or sign out and sign in again.</p>}
      <div className="testgrid">
        {KINDS.map((x) => {
          const p = byRole[x.role];
          return (
            <section key={x.k} className="panel testcard">
              <div className="tchead"><span className="fic"><Icon n={x.icon} /></span><h3>{x.title}</h3>{p && <span className="tag test">TEST</span>}</div>
              <p className="small mut">{x.text}</p>
              {p ? (
                <>
                  {x.k === 'student' && <p className="small">Student code: <b dir="ltr">{p.student_code}</b>{p.code_seen ? '' : ' · welcome not shown yet'}</p>}
                  <div className="acts">
                    <form action={switchToTest}><input type="hidden" name="kind" value={x.k} /><button className="btn sm" type="submit">Switch to {x.title.replace('Test ', 'test ')}</button></form>
                    {x.k === 'student' && <Link className="btn sm ghost" href={`/staff/students?s=${p.id}`}>Manage its access</Link>}
                    {x.k === 'student' && p.code_seen && <form action={resetTestWelcome}><button className="btn sm ghost" type="submit">Show the welcome again</button></form>}
                    <form action={deleteTestAccount}><input type="hidden" name="kind" value={x.k} /><button className="btn sm del" type="submit">Delete</button></form>
                  </div>
                </>
              ) : (
                <form action={createTestAccount}><input type="hidden" name="kind" value={x.k} /><button className="btn sm" type="submit">Create {x.title.replace('Test ', 'test ')}</button></form>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
