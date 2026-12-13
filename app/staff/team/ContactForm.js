'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { addContact } from '@/app/actions/admin';
import { useT } from '@/components/LangCtx';

export default function ContactForm() {
  const t = useT();
  const [st, act, pending] = useActionState(addContact, null);
  return (
    <form action={act} className="cform">
      <div className="row2">
        <label className="f">{t('Name', 'الاسم')}<input name="name" required maxLength={80} /><Ar>الاسم</Ar></label>
        <label className="f">{t('Mobile', 'الهاتف')}<input name="phone" type="tel" required maxLength={20} placeholder="01xxxxxxxxx" /><Ar>رقم الهاتف</Ar></label>
      </div>
      <div className="row2">
        <label className="f">{t('Job', 'الوظيفة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="job" maxLength={80} placeholder={t('Office, accounts, support…', 'المكتب، الحسابات، الدعم…')} /><Ar>الوظيفة</Ar></label>
        <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={200} /><Ar>ملاحظة</Ar></label>
      </div>
      {st && <p className={st.error ? 'err' : 'okmsg'}>{st.error || st.ok}</p>}
      <button className="btn sm" disabled={pending}>{pending ? 'Saving…' : 'Add number'}</button>
    </form>
  );
}
