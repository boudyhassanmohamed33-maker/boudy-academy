import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { signOut } from '@/app/actions/auth';
import { paymentsEnabled } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'لوحة المدرس', robots: { index: false, follow: false } };

// Hidden area: anyone who is not a teacher/admin gets "page not found" (checked on the server)
export default async function StaffLayout({ children }) {
  const { profile } = await requireStaff();
  return (
    <>
      <header className="tch">
        <div className="bar">
          <a className="logo" href="/staff" aria-label="BoUdy Academy"><img src="/logo.svg" alt="BoUdy Academy" /></a>
          <nav>
            <Link href="/staff">الرئيسية</Link>
            <Link href="/staff/subjects">موادي</Link>
            {paymentsEnabled() && <Link href="/staff/payments">الدفع</Link>}
            <Link href="/staff/students">الطلبة</Link>
            <Link href="/staff/questions">الأسئلة</Link>
          </nav>
          <div className="who">
            <span>{profile.full_name?.split(' ')[0]}</span>
            <form action={signOut}><button className="btn sm" type="submit">خروج</button></form>
          </div>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
