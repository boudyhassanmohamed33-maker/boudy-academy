'use client';
import { useActionState, useState } from 'react';
import { setAccessByEmail } from '@/app/actions/staff';

// Teacher types one or more student emails, picks the subject, then either the whole subject
// or only some lectures (each lecture opens with its video, PDF, solution and solution video),
// and opens or locks it for them.
export default function EmailAccess({ subjects, subjectId, lessons }) {
  const [st, act, pending] = useActionState(setAccessByEmail, null);
  const [sid, setSid] = useState(subjectId || (subjects?.length === 1 ? subjects[0].id : ''));
  const [scope, setScope] = useState('all');
  const list = (subjectId ? lessons : subjects?.find((x) => x.id === sid)?.lessons) || [];
  const sorted = [...list].sort((a, b) => a.position - b.position);
  const part = scope === 'some';
  return (
    <form action={act} className="panel" style={{ marginBottom: 18 }}>
      <h3 style={{ marginTop: 0 }}>افتح أو اقفل بالإيميل</h3>
      <label className="f">إيميلات الطلبة (واحد في كل سطر، أو افصل بينهم بمسافة)
        <textarea name="emails" rows={3} dir="ltr" placeholder={'student1@gmail.com\nstudent2@gmail.com'} required />
      </label>
      {subjectId ? <input type="hidden" name="subject_id" value={subjectId} /> : (
        <label className="f">المادة
          <select name="subject_id" value={sid} onChange={(e) => { setSid(e.target.value); setScope('all'); }} required>
            <option value="" disabled>اختار المادة</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      )}
      {sid && (
        <div className="opts" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '6px 0 10px' }}>
          <label><input type="radio" name="scope" value="all" checked={!part} onChange={() => setScope('all')} /> المادة كلها</label>
          <label><input type="radio" name="scope" value="some" checked={part} onChange={() => setScope('some')} disabled={!sorted.length} /> محاضرات معينة</label>
        </div>
      )}
      {part && (
        <div className="box" style={{ marginBottom: 10 }}>
          <div className="small mut" style={{ marginBottom: 6 }}>علّم على المحاضرات. كل محاضرة بتتفتح بالفيديو والـPDF والحل بتوعها.</div>
          {sorted.map((l, i) => (
            <label key={l.id} style={{ display: 'block', padding: '3px 0' }}>
              <input type="checkbox" name="lesson_id" value={l.id} /> {i + 1}. {l.title}
            </label>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" name="action" value="open" disabled={pending}>🔓 {part ? 'افتح المحاضرات دي' : 'افتح المادة'} لهم</button>
        <button className="btn sm del" name="action" value="lock" disabled={pending}>🔒 {part ? 'اقفل المحاضرات دي' : 'اقفل المادة'} عليهم</button>
      </div>
      {st?.error && <p className="err">{st.error}</p>}
      {st?.ok && <p className="okmsg">{st.ok}</p>}
      {st?.missing?.length > 0 && (
        <p className="err">الإيميلات دي لسه ما عملتش حساب على الموقع، فما اتفتحش لها حاجة: <span dir="ltr">{st.missing.join('، ')}</span>. خلي الطالب يعمل حساب بنفس الإيميل الأول، وبعدين افتحله.</p>
      )}
      <p className="small mut" style={{ marginBottom: 0 }}>الطالب لازم يكون عامل حساب بنفس الإيميل الأول. أي حساب جديد بيبدأ وكل حاجة مقفولة عليه.</p>
    </form>
  );
}
