'use client';
import { useActionState } from 'react';
import { createTeacher } from '@/app/actions/staff';
export default function Form() {
  const [s, act, pending] = useActionState(createTeacher, null);
  return (
    <form action={act} className="panel">
      <h2>حساب مدرس جديد</h2>
      <p className="small mut">المدرسين بيتعملوا من هنا بس. محدش يقدر يعمل حساب مدرس من صفحة التسجيل.</p>
      <label className="f">الاسم<input name="full_name" required /></label>
      <label className="f">الإيميل<input name="email" type="email" dir="ltr" required /></label>
      <label className="f">الموبايل<input name="phone" type="tel" /></label>
      <label className="f">كلمة سر مؤقتة <small>10 على الأقل</small><input name="password" type="text" minLength={10} autoComplete="off" required /></label>
      {s && <p className={s.error ? 'err' : 'okmsg'}>{s.error || s.ok}</p>}
      <button className="btn" disabled={pending}>اعمل الحساب</button>
    </form>
  );
}
