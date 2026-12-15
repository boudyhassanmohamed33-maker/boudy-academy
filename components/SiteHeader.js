import Link from 'next/link';
import { Logo } from './Marks';
import ThemeToggle from './ThemeToggle';
import LangToggle from './LangToggle';
import { pick } from '@/lib/i18n';
import MobileMenu from './MobileMenu';

// Public header for visitors (signed-in users get the side menu instead).
export default function SiteHeader({ lang = 'en' }) {
  const t = pick(lang);
  return (
    <header>
      <div className="bar">
        <Logo href="/" />
        {/* phones: signing in stays one tap away, outside the folded menu */}
        <Link className="btn sm hdr-login" href="/login">{t('Sign in', 'تسجيل الدخول')}</Link>
        <MobileMenu label={t('Menu', 'القائمة')} closeLabel={t('Close menu', 'إغلاق القائمة')} id="pubmenu">
        <nav aria-label={t('Main', 'القائمة')} className="pubnav">
          <Link href="/">{t('Home', 'الرئيسية')}</Link>
          <Link href="/offer">{t('What we offer', 'ماذا نقدم')}</Link>
          <Link href="/support">{t('Contact us', 'تواصل معنا')}</Link>
        </nav>
        <div className="who">
          <LangToggle lang={lang} />
          <ThemeToggle lang={lang} />
          <Link className="btn sm ghost" href="/login">{t('Sign in', 'تسجيل الدخول')}</Link>
          <Link className="btn sm" href="/signup">{t('Create account', 'إنشاء حساب')}</Link>
        </div>
        </MobileMenu>
      </div>
    </header>
  );
}
