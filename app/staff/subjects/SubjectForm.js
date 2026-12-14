'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { saveSubject } from '@/app/actions/staff';
import { useT } from '@/components/LangCtx';
import { trackName, facultyLabel, yearLabel, BUILTIN_FACULTIES, levelsFor } from '@/lib/tracks';

export default function SubjectForm({ unis, teachers, faculties, s, paid, track = '', faculty = '' }) {
  const t = useT();
  const [st, act, pending] = useActionState(saveSubject, null);
  const [mp, setMp] = useState(Number(s?.month_price ?? 0));
  const [tm, setTm] = useState(Number(s?.term_months ?? 4));
  const [td, setTd] = useState(Number(s?.term_discount ?? 10));
  const term = Math.round(mp * tm * (1 - td / 100));
  const [uni, setUni] = useState(s?.university_id || track || (unis.length === 1 ? unis[0].id : ''));
  const [fac, setFac] = useState(s ? (s.faculty || '') : faculty);
  const kind = unis.find((u) => u.id === uni)?.kind || '';
  const levels = levelsFor(kind).filter((y) => y !== 'p' || !fac || fac === 'eng');
  return (
    <form action={act} className="panel wiz">
      {s && <input type="hidden" name="id" value={s.id} />}
      <label className="f">{t('Course name', 'اسم الكورس')}<input name="name" defaultValue={s?.name} placeholder={t('e.g. Electromagnetics', 'مثال: الكهرومغناطيسية')} required /><Ar>اسم المادة</Ar></label>
      <label className="f">{t('Track', 'المسار')}
        <select name="university_id" value={uni} onChange={(e) => setUni(e.target.value)} required>
          <option value="" disabled>{t('Select', 'اختر')}</option>
          {unis.map((u) => <option key={u.id} value={u.id}>{trackName(u, t)}</option>)}
        </select>
      <Ar>الجامعة أو الثانوية العامة أو الإعدادي</Ar></label>
      {(kind === 'uni' || kind === 'school') && (
        <div className="row2">
          {kind === 'uni' && (
            <label className="f">{t('Faculty', 'الكلية')}
              <select name="faculty" value={fac} onChange={(e) => setFac(e.target.value)}>
                <option value="">{t('All faculties', 'كل الكليات')}</option>
                {(faculties?.length ? faculties : BUILTIN_FACULTIES).map((f) => <option key={f.key} value={f.key}>{facultyLabel(f.key, t, faculties)}</option>)}
                {fac && !(faculties?.length ? faculties : BUILTIN_FACULTIES).some((f) => f.key === fac) && <option value={fac}>{facultyLabel(fac, t, faculties)}</option>}
              </select></label>
          )}
          <label className="f">{kind === 'uni' ? t('Year', 'الفرقة') : t('Grade', 'الصف')}
            <select name="level" defaultValue={s?.level || ''} key={`${kind}-${fac}`}>
              <option value="">{kind === 'uni' ? t('All years', 'كل الفرق') : t('All grades', 'كل الصفوف')}</option>
              {levels.map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
            </select></label>
        </div>
      )}
      {kind && <p className="small mut" style={{ marginTop: -6 }}>{t('Students see this course only if it matches their track, faculty and year.', 'يرى الطلاب هذا الكورس فقط إذا طابق مسارهم وكليتهم وفرقتهم.')}</p>}
      {!paid && (
        <label className="f">{t('Displayed price (EGP)', 'السعر الظاهر (جنيه)')}
          <input type="number" name="month_price" min="0" step="1" defaultValue={Number(s?.month_price ?? 0)} />
        <Ar>السعر الظاهر للطالب، والصفر يخفيه</Ar></label>
      )}
      {paid && <><div className="row2">
        <label className="f">{t('Monthly price (EGP)', 'السعر الشهري (جنيه)')}<input type="number" name="month_price" min="0" step="1" value={mp} onChange={(e) => setMp(+e.target.value)} /></label>
        <label className="f">{t('Term discount %', 'خصم الترم %')}<input type="number" name="term_discount" min="0" max="90" value={td} onChange={(e) => setTd(+e.target.value)} /></label>
      </div>
      <div className="calc">{t('Term price', 'سعر الترم')}: EGP {term.toLocaleString('en-US')} {t('instead of', 'بدلًا من')} EGP {(mp * tm).toLocaleString('en-US')}</div></>}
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
          <label className="f">{t('Lead teacher', 'المدرس الرئيسي')}
            <select name="teacher_id" defaultValue={s?.teacher_id || ''}>
              <option value="">{t('Me', 'أنا')}</option>
              {teachers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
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
