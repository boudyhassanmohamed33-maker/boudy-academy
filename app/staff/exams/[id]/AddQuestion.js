'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { addQuestion } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';
import ImagePick from '@/components/ImagePick';

export default function AddQuestion({ examId }) {
  const t = useT();
  const [st, act, pending] = useActionState(addQuestion, null);
  const [kind, setKind] = useState('mcq');
  return (
    <form action={act} className="panel" key={st?.n || 'q'}>
      <h3 style={{ marginTop: 0 }}>{t('Add a question', 'إضافة سؤال')}</h3>
      <input type="hidden" name="exam_id" value={examId} />
      <div className="opts" style={{ marginBottom: 12 }}>
        <label><input type="radio" name="kind" value="mcq" checked={kind === 'mcq'} onChange={() => setKind('mcq')} />{' '}{t('Multiple choice (marked automatically)', 'اختيار من متعدد (يُصحَّح تلقائيًا)')}</label>
        <label><input type="radio" name="kind" value="essay" checked={kind === 'essay'} onChange={() => setKind('essay')} />{' '}{t('Written answer (you mark it)', 'إجابة مكتوبة (تصححها أنت)')}</label>
      </div>
      <label className="f">{t('Question', 'السؤال')}<textarea name="body" rows={3} required maxLength={4000} dir="auto" /><Ar>نص السؤال</Ar></label>
      <ImagePick name="image_path" bucket="exam-media" prefix={examId} label={t('Picture in the question', 'صورة في السؤال')} />
      {kind === 'mcq' && (
        <div className="f mcqform">
          <span style={{ fontWeight: 700 }}>{t('Choices', 'الاختيارات')}{' '}<small className="mut" style={{ fontWeight: 400 }}>{t('Tick the right one. Empty choices are left out.', 'علّم الإجابة الصحيحة. الاختيارات الفارغة لا تظهر.')}</small></span>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div className="crow" key={i}>
              <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={t(`Choice ${String.fromCharCode(65 + i)} is right`, `الاختيار ${String.fromCharCode(65 + i)} هو الصحيح`)} />
              <input name={`choice${i}`} maxLength={500} dir="auto" placeholder={`${t('Choice', 'الاختيار')} ${String.fromCharCode(65 + i)}${i < 2 ? '' : ` (${t('optional', 'اختياري')})`}`} required={i < 2} />
            </div>
          ))}
          <Ar>اكتب الاختيارات وحدد الإجابة الصحيحة</Ar>
        </div>
      )}
      <label className="f">{t('Marks', 'الدرجات')}<input type="number" name="points" min={0.25} max={100} step={0.25} defaultValue={kind === 'mcq' ? 1 : 5} key={kind} /><Ar>درجة السؤال</Ar></label>
      <details className="explain">
        <summary>{t('Model answer or explanation (optional)', 'الإجابة النموذجية أو الشرح (اختياري)')}</summary>
        <label className="f">{t('Shown to the student only after the exam ends', 'تظهر للطالب فقط بعد انتهاء الاختبار')}<textarea name="explanation" rows={3} maxLength={4000} dir="auto" /></label>
        <ImagePick name="explanation_image" bucket="exam-media" prefix={examId} label={t('Picture with the answer', 'صورة مع الإجابة')} />
      </details>
      {st && <p className={st.error ? 'err' : 'okmsg'} role="status">{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? t('Adding…', 'جارٍ الإضافة…') : t('Add question', 'إضافة السؤال')}</button>
    </form>
  );
}
