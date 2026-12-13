'use client';
import Ar from '@/components/Ar';
import { useActionState } from 'react';
import { updateProfile } from '@/app/actions/student';

export default function ProfileForm({ p, school, student }) {
  const [s, act, pending] = useActionState(updateProfile, null);
  return (
    <form action={act}>
      <label className="f">Full name<input name="full_name" defaultValue={p.full_name} maxLength={80} required /><Ar>اسمك الكامل</Ar></label>
      <div className="row2">
        <label className="f">Mobile number
          {p.phone ? <span className="ro">{p.phone}</span> : <input name="phone" type="tel" inputMode="tel" placeholder="01xxxxxxxxx" />}
        <Ar>رقم هاتفك، يُسجَّل مرة واحدة</Ar></label>
        <label className="f">Email<span className="ro">{p.email}</span><Ar>لا يمكن تغيير البريد الإلكتروني</Ar></label>
      </div>
      {school && student && (
        <div className="row2">
          <label className="f">Parent or guardian mobile <span className="req">*</span>
            <input name="guardian_phone" type="tel" inputMode="tel" defaultValue={p.guardian_phone || ''} placeholder="01xxxxxxxxx" required />
          <Ar>رقم هاتف ولي الأمر (مطلوب)</Ar></label>
          <label className="f">Parent or guardian name<input name="guardian_name" defaultValue={p.guardian_name || ''} maxLength={80} /><Ar>اسم ولي الأمر</Ar></label>
        </div>
      )}
      {student && (
        <div className="row3">
          <label className="f">{school ? 'School' : 'Faculty'}<input name="school_name" defaultValue={p.school_name || ''} maxLength={120} /><Ar>اسم المدرسة أو الكلية</Ar></label>
          <label className="f">{school ? 'Grade' : 'Academic year'}<input name="grade" defaultValue={p.grade || ''} maxLength={40} placeholder={school ? 'e.g. Grade 3' : 'e.g. Year 2'} /><Ar>الصف أو الفرقة</Ar></label>
          <label className="f">City<input name="city" defaultValue={p.city || ''} maxLength={60} /><Ar>المدينة</Ar></label>
        </div>
      )}
      {s && <p className={s.error ? 'err' : 'okmsg'} role="status">{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}
