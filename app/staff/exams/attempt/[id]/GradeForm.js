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
          <span className="qnum">{t('Question', 'سؤال')} {q.n} · {t('written answer', 'إجابة مكتوبة')} · {t('out of', 'من')} {q.max}</span>
          <div className="qbody">{q.body}</div>
          {q.img && <img className="qimg" src={q.img} alt="" />}
          <div className="answer">{q.answer || (!q.files?.length && <span className="mut">{t('No answer written.', 'لم تُكتب إجابة.')}</span>)}</div>
          {q.files?.length > 0 && (
            <div className="thumbs">
              {q.files.map((f, n) => (
                <a key={f.url} className="thumb" href={f.url} target="_blank" rel="noreferrer">
                  {f.pdf ? <span className="pdfbox">PDF</span> : <img src={f.url} alt="" />}
                  <small>{t(`File ${n + 1}`, `ملف ${n + 1}`)}</small>
                </a>
              ))}
            </div>
          )}
          <div className="row2">
            <label className="f">{t('Marks', 'الدرجات')}<input type="number" name={`points_${q.id}`} min={0} max={q.max} step={0.25} required defaultValue={q.points} /><Ar>{`الدرجة من ${q.max}`}</Ar></label>
            <label className="f">{t('Comment', 'تعليق')}{' '}<small>{t('Optional', 'اختياري')}</small><input name={`fb_${q.id}`} maxLength={2000} defaultValue={q.fb} /><Ar>تعليق على الإجابة</Ar></label>
          </div>
        </div>
      ))}
      <div className="panel">
        <label className="f">{t('Message to the student', 'رسالة إلى الطالب')}{' '}<small>{t('Optional', 'اختياري')}</small><textarea name="feedback" rows={3} maxLength={2000} defaultValue={feedback} /><Ar>ملاحظاتك العامة للطالب</Ar></label>
        {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
        <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : graded ? t('Update grade', 'تحديث الدرجة') : t('Send grade to the student', 'إرسال الدرجة للطالب')}</button>
      </div>
    </form>
  );
}
