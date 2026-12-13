'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { setAccessByEmail } from '@/app/actions/staff';

// Two steps per student email:
//   1) "course entry": the student can enter the subject (lectures stay locked);
//   2) lectures: open chosen lectures (each with its video, PDF, solution) or all of them.
const SCOPES = [
  ['subject', 'Course entry', 'Open course entry', 'Lock course'],
  ['some', 'Selected lessons', 'Open these lessons', 'Lock these lessons'],
  ['all', 'All lessons', 'Open all lessons', 'Lock all lessons'],
];

export default function EmailAccess({ subjects, subjectId, lessons }) {
  const [st, act, pending] = useActionState(setAccessByEmail, null);
  const [sid, setSid] = useState(subjectId || (subjects?.length === 1 ? subjects[0].id : ''));
  const [scope, setScope] = useState('subject');
  const list = (subjectId ? lessons : subjects?.find((x) => x.id === sid)?.lessons) || [];
  const sorted = [...list].sort((a, b) => a.position - b.position);
  const cur = SCOPES.find(([k]) => k === scope);
  return (
    <form action={act} className="panel" style={{ marginBottom: 18 }}>
      <h3 style={{ marginTop: 0 }}>Access by email</h3>
      <label className="f">Student emails <small>One per line</small>
        <textarea name="emails" rows={3} dir="ltr" placeholder={'student1@gmail.com\nstudent2@gmail.com'} required />
      <Ar>البريد الإلكتروني لكل طالب في سطر مستقل</Ar></label>
      {subjectId ? <input type="hidden" name="subject_id" value={subjectId} /> : (
        <label className="f">Course
          <select name="subject_id" value={sid} onChange={(e) => { setSid(e.target.value); setScope('subject'); }} required>
            <option value="" disabled>Select a course</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        <Ar>اختر المادة</Ar></label>
      )}
      {sid && (
        <div className="opts" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '6px 0 10px' }}>
          {SCOPES.map(([k, t]) => (
            <label key={k}><input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)}
              disabled={k !== 'subject' && !sorted.length} /> {t}</label>
          ))}
        </div>
      )}
      <p className="small mut" style={{ marginTop: 0 }}>
        {scope === 'subject' && 'The student can enter the course; lessons stay locked.'}
        {scope === 'some' && 'Opening a lesson also opens course entry.'}
        {scope === 'all' && 'Includes lessons added later.'}
      </p>
      {scope === 'some' && (
        <div className="box" style={{ marginBottom: 10 }}>
          {sorted.map((l, i) => (
            <label key={l.id} style={{ display: 'block', padding: '3px 0' }}>
              <input type="checkbox" name="lesson_id" value={l.id} /> {i + 1}. {l.title}
            </label>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" name="action" value="open" disabled={pending}>{cur[2]}</button>
        <button className="btn sm del" name="action" value="lock" disabled={pending}>{cur[3]}</button>
      </div>
      {st?.error && <p className="err">{st.error}</p>}
      {st?.ok && <p className="okmsg">{st.ok}</p>}
      {st?.missing?.length > 0 && (
        <p className="err">No account exists yet for: {st.missing.join(', ')}. The student needs to register with this email first.</p>
      )}
      
    </form>
  );
}
