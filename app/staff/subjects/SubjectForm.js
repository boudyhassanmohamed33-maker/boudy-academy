'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveSubject } from '@/app/actions/staff';

export default function SubjectForm({ unis, teachers, s, paid }) {
  const [st, act, pending] = useActionState(saveSubject, null);
  const [mp, setMp] = useState(Number(s?.month_price ?? 0));
  const [tm, setTm] = useState(Number(s?.term_months ?? 4));
  const [td, setTd] = useState(Number(s?.term_discount ?? 10));
  const term = Math.round(mp * tm * (1 - td / 100));
  return (
    <form action={act} className="panel wiz">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="f">Course name<input name="name" defaultValue={s?.name} placeholder="e.g. Electromagnetics" required /><Ar>اسم المادة</Ar></label>
      <label className="f">Track
        <select name="university_id" defaultValue={s?.university_id || (unis.length === 1 ? unis[0].id : '')} required>
          <option value="" disabled>Select</option>
          {unis.map((u) => <option key={u.id} value={u.id}>{u.kind === 'school' ? 'Thanaweya Amma' : u.name}</option>)}
        </select>
      <Ar>الثانوية العامة أو الجامعة</Ar></label>
      {!paid && (
        <label className="f">Displayed price (EGP)
          <input type="number" name="month_price" min="0" step="1" defaultValue={Number(s?.month_price ?? 0)} />
        <Ar>السعر الظاهر للطالب، والصفر يخفيه</Ar></label>
      )}
      {paid && <><div className="row2">
        <label className="f">Monthly price (EGP)<input type="number" name="month_price" min="0" step="1" value={mp} onChange={(e) => setMp(+e.target.value)} /></label>
        <label className="f">Term discount %<input type="number" name="term_discount" min="0" max="90" value={td} onChange={(e) => setTd(+e.target.value)} /></label>
      </div>
      <div className="calc">Term price: EGP {term.toLocaleString('en-US')} instead of EGP {(mp * tm).toLocaleString('en-US')}</div></>}
      <div className="row2">
        <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="discount_on" defaultChecked={!!s?.discount_on} /> Discount on<Ar>تفعيل الخصم</Ar></label>
        <label className="f">Discounted price (EGP) <small>Optional</small><input type="number" name="discount_price" min="0" step="1" defaultValue={s?.discount_price ?? ''} /><Ar>السعر بعد الخصم، والقديم يظهر مشطوب</Ar></label>
      </div>
      <details className="box">
        <summary>More settings</summary>
        <div className="row2">
          <label className="f">Name (alternate)<input name="name_en" dir="ltr" defaultValue={s?.name_en || ''} /></label>
          <label className="f">Code<input name="code" dir="ltr" defaultValue={s?.code || ''} /></label>
        </div>
        <div className="row2">
          {paid && <label className="f">Months per term<input type="number" name="term_months" min="1" max="12" value={tm} onChange={(e) => setTm(+e.target.value)} /></label>}
          <label className="f">Colour<input type="color" name="color" defaultValue={s?.color || '#023344'} style={{ minHeight: 44, width: '100%' }} /></label>
        </div>
        {teachers && (
          <label className="f">Lead teacher
            <select name="teacher_id" defaultValue={s?.teacher_id || ''}>
              <option value="">Me</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </label>
        )}
        <label className="opts"><label><input type="checkbox" name="published" defaultChecked={s ? s.published : true} /> Visible to students</label></label>
      </details>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'Saving…' : s ? 'Save' : 'Add course'}</button>
    </form>
  );
}
