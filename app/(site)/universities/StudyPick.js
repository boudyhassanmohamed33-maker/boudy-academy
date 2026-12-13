'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';
import { facultyLabel, yearLabel } from '@/lib/tracks';

// faculty, then year (Engineering has a preparatory year)
export default function StudyPick({ faculties, years, faculty: f0, year: y0 }) {
  const t = useT();
  const [faculty, setFaculty] = useState(f0);
  const ok = (y) => y !== 'p' || faculty === 'eng';
  return (
    <>
      <label className="f">{t('Faculty (optional)', 'الكلية (اختياري)')}
        <select name="faculty" value={faculty} onChange={(e) => setFaculty(e.target.value)}>
          <option value="">{t('Not chosen', 'غير محددة')}</option>
          {faculties.map((x) => <option key={x} value={x}>{facultyLabel(x, t)}</option>)}
        </select></label>
      <label className="f">{t('Year (optional)', 'الفرقة (اختياري)')}
        <select name="study_year" defaultValue={ok(y0) ? y0 : ''} key={faculty}>
          <option value="">{t('Not chosen', 'غير محددة')}</option>
          {years.filter(ok).map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
        </select></label>
    </>
  );
}
