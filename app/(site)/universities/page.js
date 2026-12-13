import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { setUniversity } from '@/app/actions/student';
import { Wm } from '@/components/Marks';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'إنت في أنهي مرحلة؟' };

// Two clear choices first: high school or universities. Universities then show the list of universities.
export default async function Universities({ searchParams }) {
  const { sb, profile } = await requireStudent();
  const sp = await searchParams;
  const { data: all } = await sb.from('universities').select('id, name, short, kind').order('name');
  const school = (all || []).find((u) => u.kind === 'school');
  const unis = (all || []).filter((u) => u.kind !== 'school');
  const pickUni = sp?.t === 'uni';
  return (
    <div className="band wz">
      <Wm style={{ color: 'var(--ink)', opacity: 0.05, width: 380, aspectRatio: '377/340', top: -40, left: -60, transform: 'rotate(-12deg)' }} />
      <div className="wrap">
        {!pickUni ? (
          <>
            <h2>إنت في أنهي مرحلة؟</h2>
            <p className="mut">اختار واحدة. تقدر تغيّرها بعدين.</p>
            <div className="tracks">
              {school && (
                <form action={setUniversity}>
                  <button name="university_id" value={school.id} className={`track ${profile.university_id === school.id ? 'on' : ''}`} type="submit">
                    <span className="em" aria-hidden="true">📘</span>
                    <b>ثانوية عامة</b>
                    <small>عربي وإنجليزي وباقي مواد الثانوية</small>
                  </button>
                </form>
              )}
              <Link href="/universities?t=uni" className={`track ${profile.university_id && profile.university_id !== school?.id ? 'on' : ''}`}>
                <span className="em" aria-hidden="true">🎓</span>
                <b>جامعات</b>
                <small>اختار جامعتك وبعدين موادها</small>
              </Link>
            </div>
          </>
        ) : (
          <>
            <Link className="back" href="/universities" style={{ color: 'var(--mut)' }}>‹ رجوع</Link>
            <h2>إنت في أنهي جامعة؟</h2>
            <p className="mut">هنعرضلك مواد جامعتك بس.</p>
            <form action={setUniversity} className="unis">
              {unis.map((u) => (
                <button key={u.id} name="university_id" value={u.id} className={`uni ${profile.university_id === u.id ? 'on' : ''}`} type="submit">
                  <span aria-hidden="true">🎓</span><span>{u.name}{u.short ? <span className="mut small"> · {u.short}</span> : null}</span>
                </button>
              ))}
              {!unis.length && <p className="mut">لسه مفيش جامعات.</p>}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
