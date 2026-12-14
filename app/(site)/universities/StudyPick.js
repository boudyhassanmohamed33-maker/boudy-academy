'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';
import { facultyLabel, yearLabel } from '@/lib/tracks';

// faculty, then year (Engineering has a preparatory year). Once a faculty is set only the academy changes it,
// because it decides which courses the student sees.
export default function StudyPick({ faculties, years, faculty: f0, year: y0 }) {
  const t = useT();
  const [faculty, setFaculty] = useState(f0);
  const locked = !!f0;
  const ok = (y) => y !== 'p' || faculty === 'eng';
  return (
    <>
      <label className="f">{t('Faculty', 'الكلية')}
        <select name="faculty" value={faculty} onChange={(e) => setFaculty(e.target.value)} disabled={locked}>
          <option value="">{t('Not chosen', 'غير محددة')}</option>
          {locked && !faculties.some((x) => x.key === faculty) && <option value={faculty}>{facultyLabel(faculty, t)}</option>}
          {faculties.map((x) => <option key={x.key} value={x.key}>{facultyLabel(x.key, t, faculties)}</option>)}
        </select>
        {locked && <span className="small mut">{t('To change your faculty, please contact the academy.', 'لتغيير الكلية برجاء التواصل مع الأكاديمية.')}</span>}
      </label>
      <label className="f">{t('Year (optional)', 'الفرقة (اختياري)')}
        <select name="study_year" defaultValue={ok(y0) ? y0 : ''} key={faculty}>
          <option value="">{t('Not chosen', 'غير محددة')}</option>
          {years.filter(ok).map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
        </select></label>
    </>
  );
}
