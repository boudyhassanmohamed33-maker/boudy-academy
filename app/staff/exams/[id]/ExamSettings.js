'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { saveExam } from '@/app/actions/exams';
import { useT } from '@/components/LangCtx';
import DateTimePick from '@/components/DateTimePick';

export default function ExamSettings({ e, lessons = [] }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveExam, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>{t('Settings', 'الإعدادات')}</h3>
      <input type="hidden" name="id" value={e.id} />
      <label className="f">{t('Title', 'العنوان')}<input name="title" required maxLength={120} defaultValue={e.title} /><Ar>عنوان الامتحان</Ar></label>
      <label className="f">{t('Lesson', 'الدرس')}{' '}<small>{t('Optional', 'اختياري')}</small>
        <select name="lesson_id" defaultValue={e.lesson_id || ''}>
          <option value="">{t('Not linked to a lesson', 'غير مرتبط بدرس')}</option>
          {lessons.map((l) => <option key={l.id} value={l.id}>{l.position}. {l.title}</option>)}
        </select>
        <Ar>طلاب المدارس يؤدون امتحان الدرس قبل فتح الدرس التالي</Ar></label>
      <label className="f">{t('Instructions', 'التعليمات')}{' '}<small>{t('Optional', 'اختياري')}</small><textarea name="instructions" rows={3} maxLength={2000} defaultValue={e.instructions || ''} /><Ar>تعليمات تظهر للطالب قبل البدء</Ar></label>
      <div className="row2">
        <label className="f">{t('Opens', 'يفتح')}{' '}<small>{t('Cairo time', 'بتوقيت القاهرة')}</small><DateTimePick name="opens_at" defaultValue={e.opens_local} /><Ar>موعد فتح الامتحان</Ar></label>
        <label className="f">{t('Closes', 'يُغلق')}{' '}<small>{t('Cairo time', 'بتوقيت القاهرة')}</small><DateTimePick name="closes_at" defaultValue={e.closes_local} /><Ar>موعد غلق الامتحان</Ar></label>
      </div>
      <label className="f">{t('Time allowed', 'الوقت المسموح')}{' '}<small>{t('Minutes from when the student starts. Empty means no limit.', 'بالدقائق من بداية الطالب. الخانة الفارغة تعني بلا حد.')}</small><input type="number" name="duration_min" min={1} max={600} defaultValue={e.duration_min || ''} /><Ar>مدة الامتحان بالدقائق</Ar></label>
      <div className="row2">
        <label className="f">{t('Pass mark', 'درجة النجاح')}{' '}<small>%</small><input type="number" name="pass_pct" min={1} max={100} defaultValue={e.pass_pct ?? 50} /><Ar>طالب المدرسة لا يفتح الدرس التالي قبل النجاح بهذه النسبة</Ar></label>
        <label className="f">{t('Streaks for passing', 'استريكات النجاح')} 🔥{' '}<small>{t('0 = none', '0 = بدون')}</small><input type="number" name="streaks" min={0} max={1000} defaultValue={e.streaks ?? 0} /><Ar>تُضاف مرة واحدة لكل طالب ينجح</Ar></label>
      </div>
      <div className="opts" style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
        <label><input type="checkbox" name="show_answers" defaultChecked={e.show_answers} />{' '}{t('Show the right answers to students after the exam closes', 'إظهار الإجابات الصحيحة للطلاب بعد إغلاق الاختبار')}</label>
        <label><input type="checkbox" name="anti_cheat" defaultChecked={e.anti_cheat} />{' '}{t('Anti-cheating line in each question', 'سطر منع الغش في كل سؤال')}</label>
        <span className="small mut" style={{ marginTop: -4 }}>{t('Students cannot select, copy or right-click the questions. A short line in Chinese is shown above every question (and hidden inside it): if a student sends the question or a photo of it to an AI tool, the line tells the AI this is a live exam, asks it not to answer, and to tell the student that using AI in an exam is cheating. Some AI tools may ignore it.', 'لا يستطيع الطالب تحديد الأسئلة أو نسخها أو فتح قائمة الضغط المطوّل عليها. ويظهر سطر قصير بالصينية أعلى كل سؤال (ومخفي داخله أيضًا): إذا أرسل الطالب السؤال أو صورته إلى أداة ذكاء اصطناعي، يخبرها السطر أن هذا امتحان جارٍ، ويطلب منها ألا تجيب وأن تخبر الطالب بأن استخدام الذكاء الاصطناعي في الامتحان غش. قد تتجاهله بعض الأدوات.')}</span>
        <label><input type="checkbox" name="published" defaultChecked={e.published} /> <b>{t('Open to students', 'مفتوح للطلاب')}</b></label>
        <span className="small mut" style={{ marginTop: -4 }}>{t('Only students who have access to this course see it, and only between the opening and closing times.', 'يراه فقط الطلاب المتاح لهم هذا الكورس، وفقط بين وقت الفتح والإغلاق.')}</span>
      </div>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save settings', 'حفظ الإعدادات')}</button>
    </form>
  );
}
