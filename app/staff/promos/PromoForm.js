'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { createPromo } from '@/app/actions/promos';
import DateTimePick from '@/components/DateTimePick';
import { useT } from '@/components/LangCtx';

// The admin's "New promo code" form: the code, the course, the discount, and who gets it.
export default function PromoForm({ courses }) {
  const t = useT();
  const [st, act, pending] = useActionState(createPromo, null);
  const ref = useRef(null);
  const [target, setTarget] = useState('random');
  const [kind, setKind] = useState('percent');
  useEffect(() => { if (st?.reset) ref.current?.reset(); }, [st]);
  return (
    <form ref={ref} action={act} className="panel workform">
      <h3 style={{ margin: 0 }}>{t('New promo code', 'كود خصم جديد')}</h3>
      <div className="row2">
        <label className="f">{t('Code (empty = made for you)', 'الكود (اتركه فارغًا ليُنشأ تلقائيًا)')}
          <input name="code" maxLength={16} dir="ltr" placeholder="BOUDY20" style={{ textTransform: 'uppercase' }} /></label>
        <label className="f">{t('Course', 'الكورس')}
          <select name="subject_id" defaultValue="">
            <option value="">{t('Any course', 'أي كورس')}</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.uni ? ` · ${c.uni}` : ''}</option>)}
          </select></label>
      </div>
      <div className="row2">
        <div className="f">{t('Discount', 'الخصم')}
          <span className="seg">
            {[['percent', t('Percent %', 'نسبة ٪')], ['amount', t('Amount EGP', 'مبلغ بالجنيه')]].map(([k, label]) => (
              <label key={k} className={kind === k ? 'on' : ''}><input type="radio" name="discount_kind" value={k} checked={kind === k} onChange={() => setKind(k)} />{label}</label>
            ))}
          </span>
        </div>
        <label className="f">{kind === 'percent' ? t('Discount %', 'نسبة الخصم ٪') : t('Discount in EGP', 'قيمة الخصم بالجنيه')}
          <input name="discount" type="number" min="1" max={kind === 'percent' ? 100 : 100000} step="any" required dir="ltr" /></label>
      </div>
      <div className="f">{t('Who sees it', 'لمن يظهر')}
        <span className="seg">
          {[['random', t('Random new students', 'طلاب جدد عشوائيًا')], ['people', t('Chosen people', 'أشخاص محددون')]].map(([k, label]) => (
            <label key={k} className={target === k ? 'on' : ''}><input type="radio" name="target" value={k} checked={target === k} onChange={() => setTarget(k)} />{label}</label>
          ))}
        </span>
      </div>
      {target === 'people' ? (
        <label className="f">{t('Emails or mobile numbers (one per line)', 'البريد الإلكتروني أو أرقام الهاتف (واحد في كل سطر)')}
          <textarea name="people" rows={4} dir="ltr" placeholder={'name@gmail.com\n01012345678'} />
          <span className="small mut">{t('Registered students see it now; the others see it when they sign up with this email or number.', 'يظهر للطلاب المسجلين فورًا، وللباقين عند التسجيل بنفس البريد أو الرقم.')}</span></label>
      ) : (
        <div className="row2">
          <label className="f">{t('How many students get it', 'عدد الطلاب الذين يحصلون عليه')}<input name="random_left" type="number" min="1" max="10000" defaultValue="10" dir="ltr" /></label>
          <label className="f">{t('Chance at each sign-up %', 'فرصة الظهور عند كل تسجيل ٪')}<input name="chance" type="number" min="1" max="100" defaultValue="50" dir="ltr" /></label>
        </div>
      )}
      <div className="row2">
        <div className="f">{t('Ends on (optional)', 'ينتهي في (اختياري)')}<DateTimePick name="expires_at" /></div>
        <label className="f">{t('Note for you (optional)', 'ملاحظة لك (اختياري)')}<input name="note" maxLength={300} /></label>
      </div>
      {st && (st.error || st.ok) && <p className={st.error ? 'err' : 'okmsg'} style={{ margin: '6px 0' }}>{st.error || st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save code', 'حفظ الكود')}</button>
    </form>
  );
}
