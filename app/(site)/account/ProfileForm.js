'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { updateProfile } from '@/app/actions/student';
import { pick } from '@/lib/i18n';

export default function ProfileForm({ p, school, student, lang = 'en' }) {
  const t = pick(lang);
  const [s, act, pending] = useActionState(updateProfile, null);
  return (
    <form action={act}>
      <label className="f">{t('Full name', 'الاسم بالكامل')}<input name="full_name" defaultValue={p.full_name} maxLength={80} required /><Ar>اسمك الكامل</Ar></label>
      <div className="row2">
        <label className="f">{t('Mobile number', 'رقم الهاتف')}
          {p.phone ? <span className="ro" dir="ltr">{p.phone}</span> : <input name="phone" dir="ltr" type="tel" inputMode="tel" placeholder="01xxxxxxxxx" />}
        <Ar>رقم هاتفك، يُسجَّل مرة واحدة</Ar></label>
        <label className="f">{t('Email', 'البريد الإلكتروني')}<span className="ro" dir="ltr">{p.email}</span><Ar>لا يمكن تغيير البريد الإلكتروني</Ar></label>
      </div>
      {school && student && (
        <div className="row2">
          <label className="f">{t('Parent or guardian mobile', 'رقم هاتف ولي الأمر')} <span className="req">*</span>
            <input name="guardian_phone" dir="ltr" type="tel" inputMode="tel" defaultValue={p.guardian_phone || ''} placeholder="01xxxxxxxxx" required />
          <Ar>رقم هاتف ولي الأمر (مطلوب)</Ar></label>
          <label className="f">{t('Parent or guardian name', 'اسم ولي الأمر')}<input name="guardian_name" defaultValue={p.guardian_name || ''} maxLength={80} /><Ar>اسم ولي الأمر</Ar></label>
        </div>
      )}
      {student && (
        <div className="row3">
          <label className="f">{school ? t('School', 'المدرسة') : t('Faculty', 'الكلية')}<input name="school_name" defaultValue={p.school_name || ''} maxLength={120} /><Ar>اسم المدرسة أو الكلية</Ar></label>
          <label className="f">{school ? t('Grade', 'الصف الدراسي') : t('Academic year', 'الفرقة الدراسية')}<input name="grade" defaultValue={p.grade || ''} maxLength={40} placeholder={school ? t('e.g. Grade 3', 'مثال: الصف الثالث') : t('e.g. Year 2', 'مثال: الفرقة الثانية')} /><Ar>الصف أو الفرقة</Ar></label>
          <label className="f">{t('City', 'المدينة')}<input name="city" defaultValue={p.city || ''} maxLength={60} /><Ar>المدينة</Ar></label>
        </div>
      )}
      {s && <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save changes', 'حفظ التعديلات')}</button>
    </form>
  );
}
