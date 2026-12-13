'use client';
import { useActionState } from 'react';
import { startExam } from '@/app/actions/exams';
import Ar from '@/components/Ar';

export default function StartExam({ examId, minutes, lang = 'en' }) {
  const t = (en, a) => (lang === 'ar' ? a : en);
  const [st, act, pending] = useActionState(startExam, null);
  return (
    <form action={act} className="panel">
      <input type="hidden" name="exam_id" value={examId} />
      <p style={{ marginTop: 0 }}>{minutes ? t(`You will have ${minutes} minutes from when you start. The exam is handed in automatically when the time ends.`, `لديك ${minutes} دقيقة من بداية الاختبار، ويتم التسليم تلقائيًا عند انتهاء الوقت.`) : t('There is no time limit. Hand in before the exam closes.', 'لا يوجد وقت محدد، برجاء التسليم قبل انتهاء موعد الاختبار.')}</p>
      <p className="small mut">{t('You can take this exam once.', 'يمكنك أداء هذا الاختبار مرة واحدة فقط.')}</p>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Starting…', 'جارٍ البدء…') : t('Start the exam', 'ابدأ الاختبار')}</button>
      <Ar>ابدأ الامتحان، ويمكنك أداؤه مرة واحدة فقط</Ar>
    </form>
  );
}
