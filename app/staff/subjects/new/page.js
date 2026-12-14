import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import SubjectForm from '../SubjectForm';
import { getT } from '@/lib/lang';
import { sortTracks } from '@/lib/tracks';
import { activeFaculties } from '@/lib/faculties';

export default async function NewSubject({ searchParams }) {
  const sp = await searchParams;
  const { lang, t } = await getT();
  const { sb, profile } = await requireAdmin();
  const facs = (await activeFaculties()).map(({ key, name_en, name_ar }) => ({ key, name_en, name_ar }));
  const [{ data: unis }, { data: teachers }] = await Promise.all([
    sb.from('universities').select('id, name, kind, position').order('position').order('name'),
    profile.role === 'admin' ? sb.from('profiles').select('id, full_name').in('role', ['teacher', 'admin']).order('full_name') : { data: null },
  ]);
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>{t('‹ Courses', '‹ الكورسات')}</Link>
      <h2>{t('New course', 'كورس جديد')}</h2>
      {!unis?.length ? <p className="panel">{t('Add a university first in', 'أضف جامعة أولًا من')}{' '}<Link href="/staff/universities">{t('Universities', 'الجامعات')}</Link>.</p>
        : <SubjectForm unis={sortTracks(unis)} teachers={teachers} faculties={facs} faculty={facs.some((f) => f.key === sp?.fac) ? sp.fac : ''} paid={paymentsEnabled()} track={(unis || []).some((u) => u.id === sp?.track) ? sp.track : ''} />}
    </div></div>
  );
}
