'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { addQuestion } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';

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
      <label className="f">{t('Question', 'السؤال')}<textarea name="body" rows={3} required maxLength={4000} /><Ar>نص السؤال</Ar></label>
      {kind === 'mcq' && (
        <div className="f mcqform">
          <span style={{ fontWeight: 700 }}>{t('Choices', 'الاختيارات')}{' '}<small className="mut" style={{ fontWeight: 400 }}>{t('Tick the right one. Empty choices are left out.', 'علّم الإجابة الصحيحة. الاختيارات الفارغة لا تظهر.')}</small></span>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div className="crow" key={i}>
              <input type="radio" name="correct" value={i} defaultChecked={i === 0} aria-label={`Choice ${String.fromCharCode(65 + i)} is right`} />
              <input name={`choice${i}`} maxLength={500} placeholder={`Choice ${String.fromCharCode(65 + i)}${i < 2 ? '' : ' (optional)'}`} required={i < 2} />
            </div>
          ))}
          <Ar>اكتب الاختيارات وحدد الإجابة الصحيحة</Ar>
        </div>
      )}
      <label className="f">{t('Marks', 'الدرجات')}<input type="number" name="points" min={0.25} max={100} step={0.25} defaultValue={kind === 'mcq' ? 1 : 5} key={kind} /><Ar>درجة السؤال</Ar></label>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? 'Adding…' : 'Add question'}</button>
    </form>
  );
}
