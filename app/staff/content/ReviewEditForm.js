'use client';
import { useActionState } from 'react';
import { updateReview, updateMaterial } from '@/app/actions/content';
import { useT } from '@/components/LangCtx';

export function ReviewEditForm({ r }) {
  const t = useT();
  const [st, act, pending] = useActionState(updateReview, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="id" value={r.id} />
      <div className="f" style={{ fontWeight: 700 }}>{t('Review type', 'نوع المراجعة')}
        <div className="opts">
          <label><input type="radio" name="kind" value="quiz" defaultChecked={r.kind === 'quiz'} />{' '}{t('Quiz', 'كويز')}</label>
          <label><input type="radio" name="kind" value="mid" defaultChecked={r.kind === 'mid'} />{' '}{t('Midterm', 'ميدترم')}</label>
          <label><input type="radio" name="kind" value="final" defaultChecked={r.kind === 'final'} />{' '}{t('Final', 'فاينل')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" defaultValue={r.title} required maxLength={200} /></label>
      <PriceInputs x={r} />
      <label className="opts"><label><input type="checkbox" name="free" defaultChecked={!!r.free} />{' '}{t('Free for every student (shows a “Free” label)', 'مجانية لكل الطلاب (يظهر عليها “مجاني”)')}</label></label>
      {st?.error && <p className="err">{st.error}</p>}
      {st?.ok && <p className="okmsg">{st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save changes', 'حفظ التغييرات')}</button>
    </form>
  );
}

export function PriceInputs({ x }) {
  const t = useT();
  return (
    <div className="row2">
      <label className="f">{t('Price (EGP)', 'السعر (جنيه)')}{' '}<small>{t('0 = no separate price', '0 = بدون سعر منفصل')}</small>
        <input type="number" name="price" min="0" step="1" dir="ltr" defaultValue={Number(x?.price) || 0} /></label>
      <label className="f">{t('Price after discount (EGP)', 'السعر بعد الخصم (جنيه)')}
        <input type="number" name="discount_price" min="0" step="1" dir="ltr" defaultValue={x?.discount_price ?? ''} />
        <span className="opts"><label><input type="checkbox" name="discount_on" defaultChecked={!!x?.discount_on} />{' '}{t('Discount on', 'تفعيل الخصم')}</label></span>
      </label>
    </div>
  );
}

export function MaterialEditForm({ m }) {
  const t = useT();
  const [st, act, pending] = useActionState(updateMaterial, null);
  return (
    <form action={act} className="panel wiz">
      <input type="hidden" name="id" value={m.id} />
      <div className="f" style={{ fontWeight: 700 }}>{t('Type', 'النوع')}
        <div className="opts">
          <label><input type="radio" name="kind" value="book" defaultChecked={m.kind !== 'bank'} />{' '}{t('Book', 'كتاب')}</label>
          <label><input type="radio" name="kind" value="bank" defaultChecked={m.kind === 'bank'} />{' '}{t('Question bank', 'بنك أسئلة')}</label>
        </div>
      </div>
      <label className="f">{t('Title', 'العنوان')}<input name="title" defaultValue={m.title} required maxLength={200} /></label>
      {st?.error && <p className="err">{st.error}</p>}
      {st?.ok && <p className="okmsg">{st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Save changes', 'حفظ التغييرات')}</button>
    </form>
  );
}
