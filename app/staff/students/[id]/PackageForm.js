'use client';
import { useActionState, useState } from 'react';
import { setStudentPackage } from '@/app/actions/signups';
import { useT } from '@/components/LangCtx';
import { trackName, facultyLabel, yearLabel, BUILTIN_FACULTIES, UNI_YEARS, SCHOOL_YEARS } from '@/lib/tracks';

// the admin changes a student's package: track, faculty and year
export default function PackageForm({ id, tracks, faculties, uni: u0, faculty: f0, year: y0 }) {
  const t = useT();
  const [st, act, pending] = useActionState(setStudentPackage, null);
  const [uni, setUni] = useState(u0 || '');
  const [fac, setFac] = useState(f0 || '');
  const kind = tracks.find((x) => x.id === uni)?.kind || '';
  const years = kind === 'school' ? SCHOOL_YEARS : kind === 'uni' ? UNI_YEARS.filter((y) => y !== 'p' || fac === 'eng') : [];
  return (
    <details className="box" style={{ marginTop: 10 }}>
      <summary>{t('Change package', 'تغيير الباقة')}</summary>
      <form action={act} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
        <input type="hidden" name="id" value={id} />
        <select name="university_id" value={uni} onChange={(e) => setUni(e.target.value)} required aria-label={t('Track', 'المسار')}>
          <option value="" disabled>{t('Track', 'المسار')}</option>
          {tracks.map((x) => <option key={x.id} value={x.id}>{trackName(x, t)}</option>)}
        </select>
        {kind === 'uni' && (
          <select name="faculty" value={fac} onChange={(e) => setFac(e.target.value)} aria-label={t('Faculty', 'الكلية')}>
            <option value="">{t('Faculty', 'الكلية')}</option>
            {(faculties?.length ? faculties : BUILTIN_FACULTIES).map((f) => <option key={f.key} value={f.key}>{facultyLabel(f.key, t, faculties)}</option>)}
            {fac && !(faculties?.length ? faculties : BUILTIN_FACULTIES).some((f) => f.key === fac) && <option value={fac}>{facultyLabel(fac, t, faculties)}</option>}
          </select>
        )}
        {years.length > 0 && (
          <select name="study_year" defaultValue={years.includes(y0) ? y0 : ''} key={`${kind}-${fac}`} aria-label={t('Year', 'السنة')}>
            <option value="">{t('Year', 'السنة')}</option>
            {years.map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
          </select>
        )}
        {st && <p className={st.error ? 'err' : 'okmsg'} role="status">{st.error ? t(st.error, 'تعذر الحفظ.') : t('Saved.', 'تم الحفظ.')}</p>}
        <button className="btn sm" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save package', 'حفظ الباقة')}</button>
      </form>
    </details>
  );
}
