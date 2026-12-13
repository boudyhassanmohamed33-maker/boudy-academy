'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { saveReview, saveMaterial } from '@/app/actions/staff';
import { FileField, VideoLink } from '@/components/Uploaders';
import { useT } from '@/components/LangCtx';

export function ReviewForm({ subjectId }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveReview, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>Review type
        <div className="opts">
          <label><input type="radio" name="kind" value="quiz" defaultChecked />{' '}{t('Quiz', 'كويز')}</label>
          <label><input type="radio" name="kind" value="mid" />{' '}{t('Midterm', 'ميدترم')}</label>
          <label><input type="radio" name="kind" value="final" />{' '}{t('Final', 'فاينل')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" placeholder={t('e.g. Quiz 1 review', 'مثال: مراجعة كويز 1')} required /><Ar>عنوان المراجعة</Ar></label>
      <VideoLink name="video_url" label={t('Review video link', 'رابط فيديو المراجعة')} hint="YouTube (unlisted) or Google Drive." />
      <FileField urlName="pdf_url" pathName="pdf_path" label={t('Review PDF link (optional)', 'رابط PDF المراجعة (اختياري)')} folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : 'Save review'}</button>
    </form>
  );
}

export function MaterialForm({ subjectId }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveMaterial, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>Type
        <div className="opts">
          <label><input type="radio" name="kind" value="book" defaultChecked />{' '}{t('Book', 'كتاب')}</label>
          <label><input type="radio" name="kind" value="bank" />{' '}{t('Question bank', 'بنك أسئلة')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" required /><Ar>عنوان الملف</Ar></label>
      <FileField urlName="file_url" pathName="file_path" label={t('Google Drive file link', 'رابط ملف على Google Drive')} folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
