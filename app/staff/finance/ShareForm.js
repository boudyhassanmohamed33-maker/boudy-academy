'use client';
import { useActionState } from 'react';
import { setShare } from '@/app/actions/finance';
import { useT } from '@/components/LangCtx';

// One small form: the teacher's percentage for the default, a teacher or a course
export default function ShareForm({ scope, target = '', value, placeholder }) {
  const t = useT();
  const [st, act, pending] = useActionState(setShare, null);
  return (
    <form action={act} className="shareform">
      <input type="hidden" name="scope" value={scope} />
      <input type="hidden" name="target" value={target} />
      <input type="number" name="percent" min={0} max={100} step="0.5" defaultValue={value ?? ''} placeholder={placeholder ?? ''} aria-label={t('Teacher percentage', 'نسبة المدرس')} />
      <span>%</span>
      <button className="btn sm" disabled={pending}>{pending ? '…' : t('Save', 'حفظ')}</button>
      {st?.error && <span className="err small">{st.error}</span>}
      {st?.ok && <span className="okmsg small">{st.ok}</span>}
    </form>
  );
}
