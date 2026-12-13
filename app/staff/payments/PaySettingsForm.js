'use client';
import { useActionState } from 'react';
import { savePaySettings } from '@/app/actions/staff';

export default function PaySettingsForm({ s }) {
  const [st, act, pending] = useActionState(savePaySettings, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>Transfer details</h3>
      <p className="small mut">Shown to students on the course page. Add at least one.</p>
      <label className="f">Vodafone Cash number<input name="vodafone_cash" inputMode="numeric" dir="ltr" defaultValue={s?.vodafone_cash || ''} placeholder="010xxxxxxxx" /></label>
      <label className="f">InstaPay address<input name="instapay" dir="ltr" defaultValue={s?.instapay || ''} placeholder="name@instapay" /></label>
      <label className="f">Note to students <small>optional</small><input name="note" defaultValue={s?.note || ''} placeholder="e.g. Include your name in the transfer note" /></label>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
