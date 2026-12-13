'use client';
import { useActionState, useState } from 'react';
import { answerQuestion } from '@/app/actions/staff';
import { FileUpload } from '@/components/Uploaders';

export default function AnswerForm({ q }) {
  const [st, act, pending] = useActionState(answerQuestion, null);
  const [kind, setKind] = useState(q.want === 'video' ? 'video' : 'voice');
  return (
    <form action={act} style={{ marginTop: 10 }}>
      <input type="hidden" name="question_id" value={q.id} />
      <label className="f">الرد كتابة<textarea name="body" /></label>
      <div className="opts" style={{ marginBottom: 8 }}>
        <label><input type="radio" name="media_kind" value="voice" checked={kind === 'voice'} onChange={() => setKind('voice')} /> فويس</label>
        <label><input type="radio" name="media_kind" value="video" checked={kind === 'video'} onChange={() => setKind('video')} /> فيديو قصير</label>
      </div>
      <FileUpload key={kind} name="media_path" bucket="answers" folder={q.id} accept={kind === 'video' ? 'video/*' : 'audio/*'} label={kind === 'video' ? 'ارفع فيديو قصير' : 'ارفع أو سجّل فويس'} />
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn sm" disabled={pending}>ابعت الرد</button>
    </form>
  );
}
