import Link from 'next/link';
import { Logo } from './Marks';
import ThemeToggle from './ThemeToggle';

// Public header for visitors (signed-in users get the side menu instead).
export default function SiteHeader() {
  return (
    <header>
      <div className="bar">
        <Logo href="/" />
        <nav aria-label="Main" />
        <div className="who">
          <ThemeToggle />
          <Link className="btn sm ghost" href="/login">Sign in</Link>
          <Link className="btn sm" href="/login?tab=up">Create account</Link>
        </div>
      </div>
    </header>
  );
}
