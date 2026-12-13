'use client';
import { useActionState } from 'react';
import { saveReview, saveMaterial } from '@/app/actions/staff';
import { FileField, VideoLink } from '@/components/Uploaders';

export function ReviewForm({ subjectId }) {
  const [st, act, pending] = useActionState(saveReview, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>نوع المراجعة
        <div className="opts">
          <label><input type="radio" name="kind" value="quiz" defaultChecked /> كويز</label>
          <label><input type="radio" name="kind" value="mid" /> ميد ترم</label>
          <label><input type="radio" name="kind" value="final" /> فاينل</label>
        </div>
      </div>
      <label className="f">العنوان<input name="title" placeholder="مثلًا: مراجعة كويز 1" required /></label>
      <VideoLink name="video_url" label="لينك فيديو المراجعة" hint="الصق لينك يوتيوب (غير مُدرج) أو جوجل درايف." />
      <FileField urlName="pdf_url" pathName="pdf_path" label="لينك PDF المراجعة (اختياري)" folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'بنحفظ...' : 'حفظ المراجعة'}</button>
    </form>
  );
}

export function MaterialForm({ subjectId }) {
  const [st, act, pending] = useActionState(saveMaterial, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>النوع
        <div className="opts">
          <label><input type="radio" name="kind" value="book" defaultChecked /> كتاب</label>
          <label><input type="radio" name="kind" value="bank" /> بنك أسئلة</label>
        </div>
      </div>
      <label className="f">العنوان<input name="title" required /></label>
      <FileField urlName="file_url" pathName="file_path" label="لينك الملف على جوجل درايف" folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'بنحفظ...' : 'حفظ'}</button>
    </form>
  );
}
