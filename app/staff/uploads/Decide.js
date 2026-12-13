'use client';
import { useActionState } from 'react';
import { decideUpload } from '@/app/actions/manage';
import { useT } from '@/components/LangCtx';

// Boudy writes any bonus he thinks the work is worth, or presses No bonus.
export default function Decide({ id }) {
  const t = useT();
  const [st, act, pending] = useActionState(decideUpload, null);
  if (st?.ok) return <p className="okmsg" style={{ margin: 0 }}>{st.ok}</p>;
  return (
    <form action={act} className="updecide">
      <input type="hidden" name="id" value={id} />
      <label className="f">{t('Bonus (EGP)', 'المكافأة (ج.م)')}
        <input name="amount" inputMode="decimal" placeholder="50" dir="ltr" maxLength={9} />
      </label>
      <label className="f">{t('Note to the assistant (optional)', 'ملاحظة للمساعد (اختياري)')}
        <input name="note" maxLength={300} placeholder={t('e.g. Clear and complete', 'مثلًا: شرح واضح وكامل')} />
      </label>
      {st?.error && <p className="err" style={{ margin: 0 }}>{st.error}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn sm" name="choice" value="bonus" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Give bonus', 'إضافة المكافأة')}</button>
        <button className="btn sm ghost" style={{ color: 'var(--ink)' }} name="choice" value="none" disabled={pending}>{t('No bonus', 'بدون مكافأة')}</button>
      </div>
    </form>
  );
}
