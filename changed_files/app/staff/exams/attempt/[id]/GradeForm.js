'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { gradeAttempt } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';

export default function GradeForm({ attemptId, essays, feedback, graded }) {
  const t = useT();
  const [st, act, pending] = useActionState(gradeAttempt, null);
  return (
    <form action={act} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
      <input type="hidden" name="attempt_id" value={attemptId} />
      {essays.map((q) => (
        <div className="qcard" key={q.id}>
          <span className="qnum">Question {q.n} · written answer · out of {q.max}</span>
          <div className="qbody">{q.body}</div>
          <div className="answer">{q.answer || <span className="mut">{t('No answer written.', 'لم تُكتب إجابة.')}</span>}</div>
          <div className="row2">
            <label className="f">{t('Marks', 'الدرجات')}<input type="number" name={`points_${q.id}`} min={0} max={q.max} step={0.25} required defaultValue={q.points} /><Ar>{`الدرجة من ${q.max}`}</Ar></label>
            <label className="f">{t('Comment', 'تعليق')}{' '}<small>{t('Optional', 'اختياري')}</small><input name={`fb_${q.id}`} maxLength={2000} defaultValue={q.fb} /><Ar>تعليق على الإجابة</Ar></label>
          </div>
        </div>
      ))}
      <div className="panel">
        <label className="f">{t('Message to the student', 'رسالة إلى الطالب')}{' '}<small>{t('Optional', 'اختياري')}</small><textarea name="feedback" rows={3} maxLength={2000} defaultValue={feedback} /><Ar>ملاحظاتك العامة للطالب</Ar></label>
        {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
        <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : graded ? 'Update grade' : 'Send grade to the student'}</button>
      </div>
    </form>
  );
}
