import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { setUniversity } from '@/app/actions/student';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose your track' };

// Two choices first: Thanaweya Amma or Universities. Universities then lists the universities.
export default async function Universities({ searchParams }) {
  const { sb, profile } = await requireStudent();
  const sp = await searchParams;
  const { t } = await getT();
  const { data: all } = await sb.from('universities').select('id, name, short, kind').order('name');
  const school = (all || []).find((u) => u.kind === 'school');
  const unis = (all || []).filter((u) => u.kind !== 'school');
  const pickUni = sp?.t === 'uni';
  return (
    <div className="band">
      <div className="wrap">
        {!pickUni ? (
          <>
            <span className="eyebrow">{t('Track', 'المسار')}</span>
            <h2>{t('Choose your track', 'اختر مسارك')}</h2>
            <div className="trackcards" style={{ maxWidth: 820 }}>
              {school && (
                <form action={setUniversity} style={{ display: 'contents' }}>
                  <button name="university_id" value={school.id} className={`tcard ${profile.university_id === school.id ? 'on' : ''}`} type="submit" style={{ font: 'inherit', textAlign: 'start', cursor: 'pointer' }}>
                    <h3>{t('Thanaweya Amma', 'الثانوية العامة')}</h3>
                    <p>{t('Secondary school courses.', 'كورسات المرحلة الثانوية.')}</p>
                  </button>
                </form>
              )}
              <Link href="/universities?t=uni" className={`tcard alt ${profile.university_id && profile.university_id !== school?.id ? 'on' : ''}`}>
                <h3>{t('Universities', 'الجامعات')}</h3>
                <p>{t('Choose your university.', 'اختر جامعتك.')}</p>
              </Link>
            </div>
          </>
        ) : (
          <>
            <Link className="back" href="/universities" style={{ color: 'var(--mut)' }}>{t('‹ Back', '› رجوع')}</Link>
            <h2>{t('Choose your university', 'اختر جامعتك')}</h2>
            <form action={setUniversity} className="unis" style={{ marginTop: 14 }}>
              {unis.map((u) => (
                <button key={u.id} name="university_id" value={u.id} className={`uni ${profile.university_id === u.id ? 'on' : ''}`} type="submit">
                  <span>{u.name}{u.short ? <span className="mut small"> · {u.short}</span> : null}</span>
                </button>
              ))}
              {!unis.length && <p className="mut">{t('No universities have been added yet.', 'لم تُضف أي جامعات بعد.')}</p>}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
