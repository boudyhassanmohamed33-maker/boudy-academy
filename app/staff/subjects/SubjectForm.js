'use client';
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
      <label className="f">اسم المادة<input name="name" defaultValue={s?.name} placeholder="مثلًا: كهرومغناطيسية" required /></label>
      <label className="f">ثانوية عامة ولا جامعة؟
        <select name="university_id" defaultValue={s?.university_id || (unis.length === 1 ? unis[0].id : '')} required>
          <option value="" disabled>اختار</option>
          {unis.map((u) => <option key={u.id} value={u.id}>{u.kind === 'school' ? '📘 ثانوية عامة' : `🎓 ${u.name}`}</option>)}
        </select>
      </label>
      {!paid && (
        <label className="f">سعر الكورس (جنيه) — للعرض بس، الطالب بيشوفه ومفيش دفع على الموقع
          <input type="number" name="month_price" min="0" step="1" defaultValue={Number(s?.month_price ?? 0)} />
          <span className="small mut">سيبه 0 لو مش عايز يظهر سعر.</span>
        </label>
      )}
      {paid && <><div className="row2">
        <label className="f">سعر الشهر (جنيه)<input type="number" name="month_price" min="0" step="1" value={mp} onChange={(e) => setMp(+e.target.value)} /></label>
        <label className="f">خصم الترم %<input type="number" name="term_discount" min="0" max="90" value={td} onChange={(e) => setTd(+e.target.value)} /></label>
      </div>
      <div className="calc">الطالب هيدفع في الترم {term.toLocaleString('ar-EG')} جنيه بدل {(mp * tm).toLocaleString('ar-EG')}</div></>}
      <details className="box">
        <summary>إعدادات إضافية (اختياري)</summary>
        <div className="row2">
          <label className="f">الاسم بالإنجليزي<input name="name_en" dir="ltr" defaultValue={s?.name_en || ''} /></label>
          <label className="f">الكود<input name="code" dir="ltr" defaultValue={s?.code || ''} /></label>
        </div>
        <div className="row2">
          {paid && <label className="f">شهور الترم<input type="number" name="term_months" min="1" max="12" value={tm} onChange={(e) => setTm(+e.target.value)} /></label>}
          <label className="f">لون المادة<input type="color" name="color" defaultValue={s?.color || '#023344'} style={{ minHeight: 44, width: '100%' }} /></label>
        </div>
        {teachers && (
          <label className="f">المدرس الأساسي <small>(تقدر تضيف مدرسين تانيين من «فريق العمل»)</small>
            <select name="teacher_id" defaultValue={s?.teacher_id || ''}>
              <option value="">أنا</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </label>
        )}
        <label className="opts"><label><input type="checkbox" name="published" defaultChecked={s ? s.published : true} /> ظاهرة للطلبة</label></label>
      </details>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? 'بنحفظ...' : s ? 'حفظ' : 'ضيف المادة'}</button>
    </form>
  );
}
