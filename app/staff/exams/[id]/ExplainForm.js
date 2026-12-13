'use client';
import { useActionState } from 'react';
import { saveExplanation } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';
import ImagePick from '@/components/ImagePick';

// The model answer of one question (students see it only after the exam ends)
export default function ExplainForm({ examId, questionId, body, imagePath, imageUrl }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveExplanation, null);
  return (
    <details className="explain">
      <summary>{body || imagePath ? t('Model answer (edit)', 'الإجابة النموذجية (تعديل)') : t('Add a model answer', 'إضافة إجابة نموذجية')}</summary>
      <form action={act}>
        <input type="hidden" name="exam_id" value={examId} />
        <input type="hidden" name="question_id" value={questionId} />
        <label className="f">{t('Shown to the student only after the exam ends', 'تظهر للطالب فقط بعد انتهاء الاختبار')}<textarea name="explanation" rows={3} maxLength={4000} dir="auto" defaultValue={body} /></label>
        <ImagePick name="explanation_image" bucket="exam-media" prefix={examId} label={t('Picture with the answer', 'صورة مع الإجابة')} initialPath={imagePath} initialUrl={imageUrl} />
        {st && <p className={st.error ? 'err' : 'okmsg'} role="status">{st.error || st.ok}</p>}
        <button className="btn sm" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save model answer', 'حفظ الإجابة النموذجية')}</button>
      </form>
    </details>
  );
}
