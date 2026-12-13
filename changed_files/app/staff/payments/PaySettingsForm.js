'use client';
import { useActionState } from 'react';
import { savePaySettings } from '@/app/actions/staff';
import { useT } from '@/components/LangCtx';

export default function PaySettingsForm({ s }) {
  const t = useT();
  const [st, act, pending] = useActionState(savePaySettings, null);
  return (
    <form action={act} className="panel">
      <h3 style={{ marginTop: 0 }}>{t('Transfer details', 'بيانات التحويل')}</h3>
      <p className="small mut">{t('Shown to students on the course page. Add at least one.', 'تظهر للطلاب في صفحة الكورس. أضف واحدًا على الأقل.')}</p>
      <label className="f">{t('Vodafone Cash number', 'رقم فودافون كاش')}<input name="vodafone_cash" inputMode="numeric" dir="ltr" defaultValue={s?.vodafone_cash || ''} placeholder="010xxxxxxxx" /></label>
      <label className="f">{t('InstaPay address', 'عنوان إنستاباي')}<input name="instapay" dir="ltr" defaultValue={s?.instapay || ''} placeholder="name@instapay" /></label>
      <label className="f">{t('Note to students', 'ملاحظة للطلاب')}{' '}<small>{t('optional', 'اختياري')}</small><input name="note" defaultValue={s?.note || ''} placeholder={t('e.g. Include your name in the transfer note', 'مثال: اكتب اسمك في ملاحظة التحويل')} /></label>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
