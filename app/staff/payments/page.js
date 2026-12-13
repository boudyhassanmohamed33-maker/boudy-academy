import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { approvePayment, rejectPayment } from '@/app/actions/staff';
import { fmtEGP } from '@/lib/util';
import PaySettingsForm from './PaySettingsForm';
import { getT } from '@/lib/lang';

const PLAN = { month: 'Monthly', term: 'Term' };
const STATUS = { paid: ['Activated', 'ok'], rejected: ['Rejected', 'bad'] };
const when = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });
const COLS = 'id, plan, amount, sender, receipt_path, status, review_note, created_at, subjects(name), student:profiles!payments_student_id_fkey(full_name, phone)';

// Pending Vodafone Cash / InstaPay requests. Only this teacher's subjects show here (checked in the database too).
export default async function Payments() {
  const { lang, t } = await getT();
  const { sb, user } = await requireTeacher();
  if (!paymentsEnabled()) notFound();
  const [{ data: settings }, { data: waiting }, { data: done }] = await Promise.all([
    sb.from('pay_settings').select('*').eq('teacher_id', user.id).maybeSingle(),
    sb.from('payments').select(COLS).eq('method', 'manual').eq('status', 'pending').order('created_at'),
    sb.from('payments').select(COLS).eq('method', 'manual').in('status', ['paid', 'rejected']).order('reviewed_at', { ascending: false }).limit(15),
  ]);
  return (
    <div className="band">
      <div className="wrap">
        <h2>{t('Payments', 'المدفوعات')}</h2>
        <p className="mut">{t('Confirm the transfer in Vodafone Cash or InstaPay before approving.', 'تأكد من وصول التحويل على فودافون كاش أو إنستاباي قبل الموافقة.')}</p>

        <h3>Awaiting approval ({waiting?.length || 0})</h3>
        {!waiting?.length && <p className="panel mut">{t('No pending requests.', 'لا توجد طلبات معلقة.')}</p>}
        {(waiting || []).map((p) => (
          <div className="preq" key={p.id}>
            <div>
              <div><b>{p.student?.full_name}</b> <span className="small mut" dir="ltr">{p.student?.phone}</span></div>
              <div>{p.subjects?.name} · {PLAN[p.plan]}</div>
              <div className="amt">{fmtEGP(p.amount, lang)}</div>
              <div className="small">{t('From:', 'من:')}{' '}<b dir="auto">{p.sender}</b> · {when(p.created_at)}</div>
              {p.receipt_path ? <a className="small" href={`/api/file/receipt/${p.id}`} target="_blank" rel="noopener">{t('Transfer receipt', 'إيصال التحويل')}</a> : <span className="small mut">{t('No receipt', 'لا يوجد إيصال')}</span>}
            </div>
            <div className="btns">
              <form action={approvePayment}><input type="hidden" name="id" value={p.id} /><button className="btn ok big">{t('Received · Activate', 'تم الاستلام · تفعيل')}</button></form>
              <form action={rejectPayment}>
                <input type="hidden" name="id" value={p.id} />
                <input name="note" placeholder={t('Reason (optional)', 'السبب (اختياري)')} />
                <button className="btn no">{t('Not received', 'لم يصل')}</button>
              </form>
            </div>
          </div>
        ))}

        <PaySettingsForm s={settings} />

        {!!done?.length && <>
          <h3>{t('Recent requests', 'أحدث الطلبات')}</h3>
          {done.map((p) => (
            <div className="lcard" key={p.id}>
              <span><b>{p.student?.full_name}</b> · {p.subjects?.name} · {PLAN[p.plan]} · {fmtEGP(p.amount, lang)}{p.review_note ? <span className="small mut"> · {p.review_note}</span> : null}</span>
              <span className={`tag ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
            </div>
          ))}
        </>}
      </div>
    </div>
  );
}
