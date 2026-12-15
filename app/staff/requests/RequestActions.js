'use client';
import { useActionState } from 'react';
import { setRequest } from '@/app/actions/access';
import { useT } from '@/components/LangCtx';

// Status buttons and a short note on one access request.
// contacted / back to new / note: admin, admin team, the course's teacher. approve / decline: admin or the course's teacher.
export default function RequestActions({ id, status, note, canDecide }) {
  const t = useT();
  const [st, act, pending] = useActionState(setRequest, null);
  const cur = st?.ok ? st.status : status;
  const Btn = ({ to, label, cls = 'ghost' }) => (
    <button className={`btn sm ${cls}`} type="submit" name="status" value={to} disabled={pending}>{label}</button>
  );
  return (
    <form action={act} className="panel reqacts">
      <input type="hidden" name="id" value={id} />
      <label className="small" htmlFor={`note-${id}`}><b>{t('Note for the team', 'ملاحظة للفريق')}</b></label>
      <textarea id={`note-${id}`} name="note" rows={2} maxLength={1000} dir="auto" defaultValue={note || ''}
        placeholder={t('e.g. Called, will pay on Sunday', 'مثال: تم الاتصال، سيدفع يوم الأحد')} />
      <div className="pacts">
        {cur === 'new' && <Btn to="contacted" label={t('Mark as contacted', 'تم التواصل')} cls="" />}
        {cur !== 'new' && cur !== 'approved' && <Btn to="new" label={t('Back to new', 'إرجاع إلى جديد')} />}
        {cur === 'contacted' && <Btn to="contacted" label={t('Save note', 'حفظ الملاحظة')} />}
        {canDecide && cur !== 'approved' && <Btn to="approved" label={t('Approve and open', 'موافقة وفتح')} cls="" />}
        {canDecide && cur !== 'declined' && cur !== 'approved' && <Btn to="declined" label={t('Decline', 'رفض')} />}
      </div>
      {!canDecide && <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Approving and opening is for the admin, or the course teacher when he takes the money himself.', 'الموافقة والفتح للمدير، أو لمدرس الكورس إذا كان يحاسب الطلاب بنفسه.')}</p>}
      {st?.error && <p className="err small" role="alert">{st.error === 'not allowed' ? t('Not allowed.', 'غير مسموح.') : t('Could not save. Please try again.', 'تعذر الحفظ. حاول مرة أخرى.')}</p>}
      {st?.ok && <p className="okmsg small" role="status">{st.status === 'approved' ? t('Approved. The course is open for the student.', 'تمت الموافقة وفُتح الكورس للطالب.') : t('Saved.', 'تم الحفظ.')}</p>}
    </form>
  );
}
