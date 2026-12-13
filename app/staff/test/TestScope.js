'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';

// Track (Thanaweya Amma or a university) and, for a teacher or an assistant, the courses.
// unis: [{ id, name, kind }], subjects: [{ id, name, university_id }]
export default function TestScope({ kind, unis, subjects, uniId, chosen, action, submit }) {
  const t = useT();
  const [uni, setUni] = useState(uniId || '');
  const list = subjects.filter((s) => !uni || s.university_id === uni);
  const name = (u) => (u.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : u.name);
  return (
    <form action={action} className="tscope">
      <input type="hidden" name="kind" value={kind} />
      <label className="f">{t('Track', 'المسار')}
        <select name="university_id" value={uni} onChange={(e) => setUni(e.target.value)} required={kind !== 'assistant'}>
          <option value="" disabled={kind !== 'assistant'}>{kind === 'assistant' ? t('All tracks', 'كل المسارات') : t('Choose a track', 'اختر المسار')}</option>
          {unis.map((u) => <option key={u.id} value={u.id}>{name(u)}</option>)}
        </select>
      </label>
      {kind !== 'student' && (
        <fieldset className="tsubs">
          <legend className="small">{t('Courses (none ticked = every course of the track)', 'الكورسات (بدون اختيار = كل كورسات المسار)')}</legend>
          {!list.length && <span className="small mut">{t('No courses in this track yet.', 'لا توجد كورسات في هذا المسار بعد.')}</span>}
          {list.map((s) => (
            <label key={s.id}><input type="checkbox" name="subjects" value={s.id} defaultChecked={chosen?.includes(s.id)} /> {s.name}</label>
          ))}
        </fieldset>
      )}
      <button className="btn sm" type="submit">{submit}</button>
    </form>
  );
}
