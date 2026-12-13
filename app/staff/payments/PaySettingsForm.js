'use client';
import { useActionState } from 'react';
import { savePaySettings } from '@/app/actions/staff';

export default function PaySettingsForm({ s }) {
  const [st, act, pending] = useActionState(savePaySettings, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>الطلبة يحوّلوا على إيه؟</h3>
      <p className="small mut">الأرقام دي بتظهر للطالب في صفحة المادة لما يشترك. اكتب واحدة على الأقل.</p>
      <label className="f">📱 رقم فودافون كاش<input name="vodafone_cash" inputMode="numeric" dir="ltr" defaultValue={s?.vodafone_cash || ''} placeholder="010xxxxxxxx" /></label>
      <label className="f">🏦 عنوان إنستاباي<input name="instapay" dir="ltr" defaultValue={s?.instapay || ''} placeholder="name@instapay" /></label>
      <label className="f">ملحوظة للطالب <small>اختياري</small><input name="note" defaultValue={s?.note || ''} placeholder="مثلًا: اكتب اسمك في رسالة التحويل" /></label>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? 'بنحفظ...' : 'حفظ'}</button>
    </form>
  );
}
