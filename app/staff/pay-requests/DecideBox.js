'use client';
import { useActionState, useState } from 'react';
import { decidePayRequest } from '@/app/actions/payRequests';
import { useT } from '@/components/LangCtx';

// The admin: approve (the amount can be changed first) or decline with an optional note.
export default function DecideBox({ id, amount }) {
  const t = useT();
  const [st, act, pending] = useActionState(decidePayRequest, null);
  const [no, setNo] = useState(false);
  if (st?.ok) return <span className="okmsg small">{st.ok}</span>;
  return (
    <form action={act} style={{ display: 'grid', gap: 6 }}>
      <input type="hidden" name="id" value={id} />
      {!no && (
        <label className="f" style={{ margin: 0 }}>{t('Amount (EGP)', 'المبلغ (جنيه)')}
          <input name="amount" type="number" min="1" max="100000" step="1" inputMode="numeric" required defaultValue={Number(amount)} style={{ maxWidth: 160 }} /></label>
      )}
      <input name="note" maxLength={500} placeholder={t('Note (optional)', 'ملاحظة (اختياري)')} aria-label={t('Note', 'ملاحظة')} />
      <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {!no ? <>
          <button className="btn sm" name="ok" value="1" disabled={pending}>✓ {t('Approve', 'موافقة')}</button>
          <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => setNo(true)}>{t('Decline', 'رفض')}</button>
        </> : <>
          <button className="btn sm del" name="ok" value="0" disabled={pending}>{t('Decline', 'رفض')}</button>
          <button type="button" className="btn sm ghost" style={{ color: 'var(--ink)' }} onClick={() => setNo(false)}>{t('Cancel', 'إلغاء')}</button>
        </>}
      </span>
      {st?.error && <span className="err small">{st.error}</span>}
    </form>
  );
}
