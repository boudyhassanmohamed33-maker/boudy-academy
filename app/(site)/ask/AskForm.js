'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { createChat } from '@/app/actions/chat';

// New named chat: the student picks one of the courses opened for them and names the chat (e.g. "Lecture 1")
export default function AskForm({ subjects, preset, lang = 'en' }) {
  const t = (en, a) => (lang === 'ar' ? a : en);
  const [state, act, pending] = useActionState(createChat, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>{t('New chat', 'محادثة جديدة')}</h3>
      <label className="f">{t('Course', 'الكورس')}
        <select name="subject_id" defaultValue={preset || (subjects.length === 1 ? subjects[0].id : '')} required>
          <option value="" disabled>{t('Select a course', 'اختر الكورس')}</option>
          {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      <Ar>اختر المادة</Ar></label>
      <label className="f">{t('Chat title', 'عنوان المحادثة')}
        <input name="title" maxLength={80} placeholder={t('e.g. Lecture 1, Problem 3', 'مثال: المحاضرة 1، المسألة 3')} required />
      <Ar>عنوان مختصر لسؤالك</Ar></label>
      {state?.error && <p className="err">{state.error}</p>}
      <button className="btn" disabled={pending} style={{ width: '100%', marginTop: 6 }}>{pending ? t('Please wait…', 'برجاء الانتظار…') : t('Start chat', 'ابدأ المحادثة')}</button>
    </form>
  );
}
