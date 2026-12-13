'use client';
import { useActionState } from 'react';
import { createChat } from '@/app/actions/chat';

// New named chat: the student picks one of the subjects opened for them and names the chat (e.g. «المحاضرة 1»)
export default function AskForm({ subjects, preset }) {
  const [state, act, pending] = useActionState(createChat, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>شات جديد</h3>
      <label className="f">المادة
        <select name="subject_id" defaultValue={preset || (subjects.length === 1 ? subjects[0].id : '')} required>
          <option value="" disabled>اختار المادة</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <label className="f">اسم الشات
        <input name="title" maxLength={80} placeholder="مثلًا: المحاضرة 1 أو مسألة 3" required />
      </label>
      {state?.error && <p className="err">{state.error}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%', marginTop: 6 }}>{pending ? 'لحظة...' : 'افتح الشات'}</button>
    </form>
  );
}
