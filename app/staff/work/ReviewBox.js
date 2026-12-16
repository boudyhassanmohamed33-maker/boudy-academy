'use client';
import { useActionState, useState } from 'react';
import { reviewTask, moveTaskDue, editTask } from '@/app/actions/tasks';
import DateTimePick from '@/components/DateTimePick';
import { useT } from '@/components/LangCtx';

// Accept a finished task, or send it back with what needs fixing.
// needAmount: the task has no amount yet, so accepting asks for it (0 allowed) and adds it to the member's dues.
export function ReviewBox({ id, needAmount = false }) {
  const t = useT();
  const [st, act, pending] = useActionState(reviewTask, null);
  const [back, setBack] = useState(false);
  if (st?.ok) return <span className="okmsg small">{st.ok}</span>;
  return (
    <form action={act} style={{ display: 'grid', gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      {back && <textarea name="note" rows={2} maxLength={500} required placeholder={t('What needs fixing', 'المطلوب تعديله')} />}
      {needAmount && !back && (
        <label className="f" style={{ margin: 0 }}>{t('Amount for this task (EGP)', 'مبلغ المهمة (ج.م)')}
          <input name="amount" type="number" min="0" max="100000" step="1" inputMode="numeric" required placeholder="0" style={{ maxWidth: 160 }} />
          <span className="small mut">{t('Added to the member’s dues and shown to them when you accept. 0 = no amount.', 'يُضاف إلى مستحقات العضو ويظهر له عند القبول. 0 = بدون مبلغ.')}</span></label>
      )}
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {!back && <button className="btn sm" name="ok" value="1" disabled={pending}>✓ {needAmount ? t('Accept and add the amount', 'قبول وإضافة المبلغ') : t('Accept', 'قبول')}</button>}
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

// The admin changes the title or details of a running task (also one the admin team gave)
export function EditTask({ id, title, details }) {
  const t = useT();
  const [st, act, pending] = useActionState(editTask, null);
  return (
    <details>
      <summary className="small">{t('Edit the task', 'تعديل المهمة')}</summary>
      <form action={act} style={{ display: 'grid', gap: 6, marginTop: 6 }}>
        <input type="hidden" name="id" value={id} />
        <input name="title" required maxLength={160} defaultValue={title} aria-label={t('Task title', 'عنوان المهمة')} />
        <textarea name="details" rows={2} maxLength={2000} defaultValue={details} aria-label={t('Details', 'التفاصيل')} />
        <button className="btn sm" disabled={pending}>{t('Save', 'حفظ')}</button>
        {st && <span className={st.error ? 'err small' : 'okmsg small'}>{st.error || st.ok}</span>}
      </form>
    </details>
  );
}
