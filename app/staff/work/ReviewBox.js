'use client';
import { useActionState, useState } from 'react';
import { reviewTask, moveTaskDue } from '@/app/actions/tasks';
import DateTimePick from '@/components/DateTimePick';
import { useT } from '@/components/LangCtx';

// Accept a finished task, or send it back with what needs fixing
export function ReviewBox({ id }) {
  const t = useT();
  const [st, act, pending] = useActionState(reviewTask, null);
  const [back, setBack] = useState(false);
  if (st?.ok) return <span className="okmsg small">{st.ok}</span>;
  return (
    <form action={act} style={{ display: 'grid', gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      {back && <textarea name="note" rows={2} maxLength={500} required placeholder={t('What needs fixing', 'المطلوب تعديله')} />}
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {!back && <button className="btn sm" name="ok" value="1" disabled={pending}>✓ {t('Accept', 'قبول')}</button>}
        {!back ? <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => setBack(true)}>{t('Send back', 'إعادة للتعديل')}</button>
          : <>
            <button className="btn sm" name="ok" value="0" disabled={pending}>{t('Send back', 'إعادة للتعديل')}</button>
            <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => setBack(false)}>{t('Cancel', 'إلغاء')}</button>
          </>}
      </span>
      {st?.error && <span className="err small">{st.error}</span>}
    </form>
  );
}

// Move the end date of a running task
export function MoveDue({ id, due }) {
  const t = useT();
  const [st, act, pending] = useActionState(moveTaskDue, null);
  return (
    <details>
      <summary className="small">{t('Change the end date', 'تغيير الموعد النهائي')}</summary>
      <form action={act} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
        <input type="hidden" name="id" value={id} />
        <DateTimePick name="due_at" defaultValue={due} />
        <button className="btn sm" disabled={pending}>{t('Save', 'حفظ')}</button>
        {st && <span className={st.error ? 'err small' : 'okmsg small'}>{st.error || st.ok}</span>}
      </form>
    </details>
  );
}
