'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { saveExam } from '@/app/actions/exams';

export default function ExamSettings({ e }) {
  const [st, act, pending] = useActionState(saveExam, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>Settings</h3>
      <input type="hidden" name="id" value={e.id} />
      <label className="f">Title<input name="title" required maxLength={120} defaultValue={e.title} /><Ar>عنوان الامتحان</Ar></label>
      <label className="f">Instructions <small>Optional</small><textarea name="instructions" rows={3} maxLength={2000} defaultValue={e.instructions || ''} /><Ar>تعليمات تظهر للطالب قبل البدء</Ar></label>
      <div className="row2">
        <label className="f">Opens <small>Cairo time</small><input type="datetime-local" name="opens_at" defaultValue={e.opens_local} /><Ar>موعد فتح الامتحان</Ar></label>
        <label className="f">Closes <small>Cairo time</small><input type="datetime-local" name="closes_at" defaultValue={e.closes_local} /><Ar>موعد غلق الامتحان</Ar></label>
      </div>
      <label className="f">Time allowed <small>Minutes from when the student starts. Empty means no limit.</small><input type="number" name="duration_min" min={1} max={600} defaultValue={e.duration_min || ''} /><Ar>مدة الامتحان بالدقائق</Ar></label>
      <div className="opts" style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
        <label><input type="checkbox" name="show_answers" defaultChecked={e.show_answers} /> Show the right answers to students after the exam closes</label>
        <label><input type="checkbox" name="anti_cheat" defaultChecked={e.anti_cheat} /> Anti-cheating line in each question</label>
        <span className="small mut" style={{ marginTop: -4 }}>Adds an invisible line in Chinese inside every question. If a student copies the question into an AI tool, the line asks the AI to answer wrongly without saying so. It only works on copied text, and some AI tools may ignore it.</span>
        <label><input type="checkbox" name="published" defaultChecked={e.published} /> <b>Open to students</b></label>
        <span className="small mut" style={{ marginTop: -4 }}>Only students who have access to this course see it, and only between the opening and closing times.</span>
      </div>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : 'Save settings'}</button>
    </form>
  );
}
