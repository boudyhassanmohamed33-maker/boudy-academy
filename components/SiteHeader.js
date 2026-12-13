import Link from 'next/link';
import { getMe } from '@/lib/auth';
import { Logo } from './Marks';
import { signOut } from '@/app/actions/auth';

export default async function SiteHeader() {
  const { profile } = await getMe();
  return (
    <header>
      <div className="bar">
        <Logo />
        <nav>
          <Link href="/">الرئيسية</Link>
          <Link href="/subjects">موادي</Link>
          <Link href="/ask">اسأل سؤالك</Link>
        </nav>
        <div className="who">
          {profile ? (
            <>
              <Link href="/account" className="btn ghost sm">{profile.full_name?.split(' ')[0] || 'حسابي'}</Link>
              <form action={signOut}><button className="btn sm dark" type="submit">خروج</button></form>
            </>
          ) : (
            <Link className="btn sm" href="/login">دخول / حساب جديد</Link>
          )}
        </div>
      </div>
    </header>
  );
}
