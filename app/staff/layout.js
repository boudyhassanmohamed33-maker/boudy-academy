import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { signOut } from '@/app/actions/auth';
import { paymentsEnabled } from '@/lib/site';
import { roleLabel } from '@/lib/roles';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'لوحة الفريق', robots: { index: false, follow: false } };

// Hidden area: anyone who is not on the team gets "page not found" (checked on the server).
// Each job sees only its own links: the assistant sees the chats only.
export default async function StaffLayout({ children }) {
  const { profile } = await requireStaff();
  const role = profile.role;
  const teacher = role === 'teacher' || role === 'admin';
  return (
    <>
      <header className="tch">
        <div className="bar">
          <a className="logo" href="/staff" aria-label="BoUdy Academy"><img src="/logo.svg" alt="BoUdy Academy" /></a>
          <nav>
            <Link href="/staff">الرئيسية</Link>
            {teacher && <Link href="/staff/subjects">{role === 'admin' ? 'المواد' : 'موادي'}</Link>}
            {teacher && paymentsEnabled() && <Link href="/staff/payments">الدفع</Link>}
            {teacher && <Link href="/staff/students">الطلبة</Link>}
            <Link href="/staff/chats">الشات</Link>
            {role === 'admin' && <Link href="/staff/team">فريق العمل</Link>}
          </nav>
          <div className="who">
            <span>{profile.full_name?.split(' ')[0]} <small style={{ opacity: 0.7 }}>· {roleLabel(profile)}</small></span>
            <form action={signOut}><button className="btn sm" type="submit">خروج</button></form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
