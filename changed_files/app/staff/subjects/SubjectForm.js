'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveSubject } from '@/app/actions/staff';
import { useT } from '@/components/LangCtx';

export default function SubjectForm({ unis, teachers, s, paid }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveSubject, null);
  const [mp, setMp] = useState(Number(s?.month_price ?? 0));
  const [tm, setTm] = useState(Number(s?.term_months ?? 4));
  const [td, setTd] = useState(Number(s?.term_discount ?? 10));
  const term = Math.round(mp * tm * (1 - td / 100));
  return (
    <form action={act} className="panel wiz">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="f">{t('Course name', 'اسم الكورس')}<input name="name" defaultValue={s?.name} placeholder={t('e.g. Electromagnetics', 'مثال: الكهرومغناطيسية')} required /><Ar>اسم المادة</Ar></label>
      <label className="f">Track
        <select name="university_id" defaultValue={s?.university_id || (unis.length === 1 ? unis[0].id : '')} required>
          <option value="" disabled>{t('Select', 'اختر')}</option>
          {unis.map((u) => <option key={u.id} value={u.id}>{u.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : u.name}</option>)}
        </select>
      <Ar>الثانوية العامة أو الجامعة</Ar></label>
      {!paid && (
        <label className="f">Displayed price (EGP)
          <input type="number" name="month_price" min="0" step="1" defaultValue={Number(s?.month_price ?? 0)} />
        <Ar>السعر الظاهر للطالب، والصفر يخفيه</Ar></label>
      )}
      {paid && <><div className="row2">
        <label className="f">{t('Monthly price (EGP)', 'السعر الشهري (جنيه)')}<input type="number" name="month_price" min="0" step="1" value={mp} onChange={(e) => setMp(+e.target.value)} /></label>
        <label className="f">{t('Term discount %', 'خصم الترم %')}<input type="number" name="term_discount" min="0" max="90" value={td} onChange={(e) => setTd(+e.target.value)} /></label>
      </div>
      <div className="calc">Term price: EGP {term.toLocaleString('en-US')} instead of EGP {(mp * tm).toLocaleString('en-US')}</div></>}
      <div className="row2">
        <label className="f" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><input type="checkbox" name="discount_on" defaultChecked={!!s?.discount_on} />{' '}{t('Discount on', 'تفعيل الخصم')}<Ar>تفعيل الخصم</Ar></label>
        <label className="f">{t('Discounted price (EGP)', 'السعر بعد الخصم (جنيه)')}{' '}<small>{t('Optional', 'اختياري')}</small><input type="number" name="discount_price" min="0" step="1" defaultValue={s?.discount_price ?? ''} /><Ar>السعر بعد الخصم، والقديم يظهر مشطوب</Ar></label>
      </div>
      <details className="box">
        <summary>{t('More settings', 'إعدادات أخرى')}</summary>
        <div className="row2">
          <label className="f">{t('Name (alternate)', 'اسم بديل')}<input name="name_en" dir="ltr" defaultValue={s?.name_en || ''} /></label>
          <label className="f">{t('Code', 'الكود')}<input name="code" dir="ltr" defaultValue={s?.code || ''} /></label>
        </div>
        <div className="row2">
          {paid && <label className="f">{t('Months per term', 'عدد شهور الترم')}<input type="number" name="term_months" min="1" max="12" value={tm} onChange={(e) => setTm(+e.target.value)} /></label>}
          <label className="f">{t('Colour', 'اللون')}<input type="color" name="color" defaultValue={s?.color || '#023344'} style={{ minHeight: 44, width: '100%' }} /></label>
        </div>
        {teachers && (
          <label className="f">Lead teacher
            <select name="teacher_id" defaultValue={s?.teacher_id || ''}>
              <option value="">{t('Me', 'أنا')}</option>
              {teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </select>
          </label>
        )}
        <label className="opts"><label><input type="checkbox" name="published" defaultChecked={s ? s.published : true} />{' '}{t('Visible to students', 'ظاهر للطلاب')}</label></label>
      </details>
      {st?.error && <p className="err">{st.error}</p>}
      <button className="btn big" disabled={pending} style={{ width: '100%' }}>{pending ? t('Saving…', 'جارٍ الحفظ…') : s ? t('Save', 'حفظ') : t('Add course', 'إضافة كورس')}</button>
    </form>
  );
}
