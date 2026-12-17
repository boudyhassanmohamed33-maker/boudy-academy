'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { updateProfile } from '@/app/actions/student';
import { pick } from '@/lib/i18n';

export default function ProfileForm({ p, school, student, mustUni = false, lang = 'en' }) {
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
      {student && (
        <label className="f">{t('WhatsApp number (optional)', 'رقم واتساب (اختياري)')}
          <input name="whatsapp" dir="ltr" type="tel" inputMode="tel" defaultValue={p.whatsapp || ''} placeholder={p.phone || '01xxxxxxxxx'} maxLength={20} />
        <Ar>اتركه فارغًا إذا كان نفس رقم الهاتف</Ar></label>
      )}
      {mustUni && (
        <label className="f">{t('University ID', 'الرقم الجامعي')} {!p.must_id && <span className="req">*</span>}
          {p.must_id ? <span className="ro" dir="ltr">{p.must_id}</span> : <input name="must_id" dir="ltr" inputMode="numeric" autoComplete="off" maxLength={20} placeholder={t('Your MUST ID', 'الـ ID الخاص بك في جامعة مصر')} required />}
        <Ar>{p.must_id ? 'يتغير عن طريق الأكاديمية فقط' : 'الرقم الجامعي في جامعة مصر (مطلوب)'}</Ar></label>
      )}
      {school && student && (
        <div className="row2">
          <label className="f">{t('Parent or guardian mobile', 'رقم هاتف ولي الأمر')} <span className="req">*</span>
            <input name="guardian_phone" dir="ltr" type="tel" inputMode="tel" defaultValue={p.guardian_phone || ''} placeholder="01xxxxxxxxx" required />
          <Ar>رقم هاتف ولي الأمر (مطلوب)</Ar></label>
          <label className="f">{t('Parent or guardian name', 'اسم ولي الأمر')}<input name="guardian_name" defaultValue={p.guardian_name || ''} maxLength={80} /><Ar>اسم ولي الأمر</Ar></label>
        </div>
      )}
      {student && (
        <div className="row2">
          {school && <label className="f">{t('School', 'المدرسة')}<input name="school_name" defaultValue={p.school_name || ''} maxLength={120} /><Ar>اسم المدرسة</Ar></label>}
          {!school && <input type="hidden" name="school_name" value={p.school_name || ''} />}
          <label className="f">{t('City', 'المدينة')}<input name="city" defaultValue={p.city || ''} maxLength={60} /><Ar>المدينة</Ar></label>
        </div>
      )}
      {s && <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save changes', 'حفظ التعديلات')}</button>
    </form>
  );
}
