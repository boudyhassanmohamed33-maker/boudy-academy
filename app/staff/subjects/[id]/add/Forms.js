'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { saveReview, saveMaterial } from '@/app/actions/staff';
import { FileField, VideoLink } from '@/components/Uploaders';

export function ReviewForm({ subjectId }) {
  const [st, act, pending] = useActionState(saveReview, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>Review type
        <div className="opts">
          <label><input type="radio" name="kind" value="quiz" defaultChecked /> Quiz</label>
          <label><input type="radio" name="kind" value="mid" /> Midterm</label>
          <label><input type="radio" name="kind" value="final" /> Final</label>
        </div>
      </div>
      <label className="f">Title<input name="title" placeholder="e.g. Quiz 1 review" required /><Ar>عنوان المراجعة</Ar></label>
      <VideoLink name="video_url" label="Review video link" hint="YouTube (unlisted) or Google Drive." />
      <FileField urlName="pdf_url" pathName="pdf_path" label="Review PDF link (optional)" folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : 'Save review'}</button>
    </form>
  );
}

export function MaterialForm({ subjectId }) {
  const [st, act, pending] = useActionState(saveMaterial, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="subject_id" value={subjectId} />
      <div className="f" style={{ fontWeight: 700 }}>Type
        <div className="opts">
          <label><input type="radio" name="kind" value="book" defaultChecked /> Book</label>
          <label><input type="radio" name="kind" value="bank" /> Question bank</label>
        </div>
      </div>
      <label className="f">Title<input name="title" required /><Ar>عنوان الملف</Ar></label>
      <FileField urlName="file_url" pathName="file_path" label="Google Drive file link" folder={subjectId} />
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
