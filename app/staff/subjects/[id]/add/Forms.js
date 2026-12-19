'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { saveReview, saveMaterial } from '@/app/actions/staff';
import { FileField } from '@/components/Uploaders';
import { useT } from '@/components/LangCtx';
import { PriceInputs } from '@/app/staff/content/ReviewEditForm';

export function ReviewForm({ subjectId, lesson }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveReview, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      {lesson && <><input type="hidden" name="lesson_id" value={lesson.id} /><p className="small"><b>{t('Lesson', 'الدرس')}:</b> {lesson.title}</p></>}
      <div className="f" style={{ fontWeight: 700 }}>{t('Review type', 'نوع المراجعة')}
        <div className="opts">
          <label><input type="radio" name="kind" value="quiz" defaultChecked />{' '}{t('Quiz', 'كويز')}</label>
          <label><input type="radio" name="kind" value="mid" />{' '}{t('Midterm', 'ميدترم')}</label>
          <label><input type="radio" name="kind" value="final" />{' '}{t('Final', 'فاينل')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" placeholder={t('e.g. Quiz 1 review', 'مثال: مراجعة كويز 1')} required /><Ar>عنوان المراجعة</Ar></label>
      <PriceInputs x={null} />
      <label className="opts"><label><input type="checkbox" name="free" />{' '}{t('Free for every student (shows a “Free” label)', 'مجانية لكل الطلاب (يظهر عليها “مجاني”)')}</label></label>
      <p className="small mut">{t('After saving, you add the videos, questions, answers and solution on the next page.', 'بعد الحفظ تضيف الفيديوهات والأسئلة والإجابات والحل في الصفحة التالية.')}</p>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save and continue', 'حفظ والمتابعة')}</button>
    </form>
  );
}

export function MaterialForm({ subjectId, upload = false }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveMaterial, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>{t('Type', 'النوع')}
        <div className="opts">
          <label><input type="radio" name="kind" value="book" defaultChecked />{' '}{t('Book', 'كتاب')}</label>
          <label><input type="radio" name="kind" value="bank" />{' '}{t('Question bank', 'بنك أسئلة')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" required /><Ar>عنوان الملف</Ar></label>
      <FileField urlName="file_url" pathName="file_path" label={t('Google Drive file link (optional, you can add more files later)', 'رابط ملف على Google Drive (اختياري، يمكنك إضافة ملفات أخرى لاحقًا)')} folder={subjectId} upload={upload} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save and continue', 'حفظ والمتابعة')}</button>
    </form>
  );
}
