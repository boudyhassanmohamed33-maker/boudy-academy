'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { createExam } from '@/app/actions/exams';

export default function NewExam({ subjects, pick }) {
  const [st, act, pending] = useActionState(createExam, null);
  return (
    <form action={act} className="panel">
      <h2 style={{ marginTop: 0 }}>New exam</h2>
      <label className="f">Course
        <select name="subject_id" required defaultValue={pick}>
          <option value="" disabled>Choose a course</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <Ar>المادة التي يتبعها الامتحان</Ar>
      </label>
      <label className="f">Title<input name="title" required maxLength={120} placeholder="Quiz 1, Midterm…" /><Ar>عنوان الامتحان</Ar></label>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn" disabled={pending || !subjects.length} style={{ width: '100%' }}>{pending ? 'Creating…' : 'Create and add questions'}</button>
      {!subjects.length && <p className="small mut">No courses are assigned to you yet.</p>}
    </form>
  );
}
