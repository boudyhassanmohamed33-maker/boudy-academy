'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { createExam } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';

export default function NewExam({ subjects, pick, lesson }) {
  const t = useT();
  const [st, act, pending] = useActionState(createExam, null);
  return (
    <form action={act} className="panel">
      <h2 style={{ marginTop: 0 }}>{t('New exam', 'اختبار جديد')}</h2>
      <label className="f">{t('Course', 'الكورس')}
        <select name="subject_id" required defaultValue={pick}>
          <option value="" disabled>{t('Choose a course', 'اختر كورسًا')}</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <Ar>المادة التي يتبعها الامتحان</Ar>
      </label>
      {lesson && <><input type="hidden" name="lesson_id" value={lesson.id} /><p className="small"><b>{t('Lesson', 'الدرس')}:</b> {lesson.title}</p></>}
      <label className="f">{t('Title', 'العنوان')}<input name="title" required maxLength={120} placeholder={t('Quiz 1, Midterm…', 'كويز 1، ميدترم…')} /><Ar>عنوان الامتحان</Ar></label>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn" disabled={pending || !subjects.length} style={{ width: '100%' }}>{pending ? t('Creating…', 'جارٍ الإنشاء…') : t('Create and add questions', 'إنشاء وإضافة الأسئلة')}</button>
      {!subjects.length && <p className="small mut">{t('No courses are assigned to you yet.', 'لم تُسند إليك أي كورسات بعد.')}</p>}
    </form>
  );
}
