'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { createChat } from '@/app/actions/chat';

// New named chat: the student picks one of the courses opened for them and names the chat (e.g. "Lecture 1")
export default function AskForm({ subjects, preset }) {
  const [state, act, pending] = useActionState(createChat, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>New chat</h3>
      <label className="f">Course
        <select name="subject_id" defaultValue={preset || (subjects.length === 1 ? subjects[0].id : '')} required>
          <option value="" disabled>Select a course</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      <Ar>اختر المادة</Ar></label>
      <label className="f">Chat title
        <input name="title" maxLength={80} placeholder="e.g. Lecture 1, Problem 3" required />
      <Ar>عنوان مختصر لسؤالك</Ar></label>
      {state?.error && <p className="err">{state.error}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%', marginTop: 6 }}>{pending ? 'Please wait…' : 'Start chat'}</button>
    </form>
  );
}
