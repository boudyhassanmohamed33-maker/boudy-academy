import Link from 'next/link';
import { facultyLabel } from '@/lib/tracks';

// Admin chips to move between faculties (Engineering, Computer Science, Science, and any added later).
// "All" shows every course; a faculty shows its own courses plus the ones open to all faculties.
export default function FacultySwitch({ t, facs, current, base, params = {}, admin }) {
  const href = (f) => {
    const q = new URLSearchParams(Object.entries({ ...params, fac: f }).filter(([, v]) => v));
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };
  const shown = (facs || []).filter((f) => f.active !== false || f.key === current);
  return (
    <nav className="facsw" aria-label={t('Faculty', 'الكلية')}>
      <span className="small mut">{t('Faculty', 'الكلية')}</span>
      <Link className={!current ? 'on' : ''} href={href('')}>{t('All', 'الكل')}</Link>
      {shown.map((f) => <Link key={f.key} className={current === f.key ? 'on' : ''} href={href(f.key)}>{facultyLabel(f.key, t, facs)}</Link>)}
      {admin && <Link className="add" href="/staff/faculties">+ {t('Faculties', 'الكليات')}</Link>}
    </nav>
  );
}

// does a course show under the chosen faculty?
export const inFaculty = (s, fac) => !fac || s?.universities?.kind !== 'uni' || !s?.faculty || s.faculty === fac;
