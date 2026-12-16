import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { roleLabel } from '@/lib/roles';
import { cairo, fmtEGP } from '@/lib/util';
import { withdrawPayRequest } from '@/app/actions/payRequests';
import ConfirmButton from '@/components/Confirm';
import AskForm from './AskForm';
import DecideBox from './DecideBox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Bonus and deduction requests' };

// The admin team asks for a bonus or a deduction for a team member, with the reason; the admin approves or declines.
// The admin team sees only their own requests and where each stands, never anyone's balance or earnings.
export default async function PayRequests() {
  const { lang, t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'manager'].includes(profile.role)) notFound();
  const admin = profile.role === 'admin';
  const kindTag = (k) => (k === 'bonus'
    ? <span className="tag ok">{t('Bonus', 'بونص')}</span>
    : <span className="tag bad">{t('Deduction', 'خصم')}</span>);
  const statusTag = (s) => (s === 'approved' ? <span className="tag ok">{t('Approved', 'تمت الموافقة')}</span>
    : s === 'rejected' ? <span className="tag bad">{t('Declined', 'مرفوض')}</span> : <span className="tag or">{t('Waiting for the admin', 'بانتظار المدير')}</span>);

  if (admin) {
    const sel = 'id, kind, amount, final_amount, reason, status, admin_note, created_at, decided_at, staff:profiles!pay_requests_staff_id_fkey(id, full_name, email, student_code, role), by:profiles!pay_requests_requested_by_fkey(id, full_name, email)';
    const [{ data: waiting }, { data: done }] = await Promise.all([
      sb.from('pay_requests').select(sel).eq('status', 'pending').order('created_at').limit(200),
      sb.from('pay_requests').select(sel).neq('status', 'pending').order('decided_at', { ascending: false }).limit(60),
    ]);
    const who = (r) => <>{r.staff?.full_name || r.staff?.email || t('Former member', 'عضو سابق')}{r.staff?.student_code ? ` · ${r.staff.student_code}` : ''} · {roleLabel(r.staff, lang)}</>;
    return (
      <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <h2 style={{ margin: 0 }}>{t('Bonus and deduction requests', 'طلبات البونص والخصم')}</h2>
          <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/pay">{t('Team pay ›', 'مستحقات الفريق ›')}</Link>
        </div>
        <p className="small mut">{t('Requests from the admin team. Only your approval adds the bonus or deduction to the member’s pay, with the reason. You can change the amount before approving.', 'طلبات من التيم الإداري. لا يُضاف البونص أو الخصم إلى مستحقات العضو إلا بموافقتك، ويظهر له السبب. يمكنك تعديل المبلغ قبل الموافقة.')}</p>
        <h3>{t('Waiting for you', 'بانتظارك')} <span className="tag">{waiting?.length || 0}</span></h3>
        {!waiting?.length ? <p className="mut small">{t('Nothing is waiting.', 'لا يوجد شيء في الانتظار.')}</p> : (
          <div className="worklist">
            {waiting.map((r) => (
              <div className="workrow" key={r.id}>
                <div className="top">
                  <span><b>{who(r)}</b><br /><span className="small mut">{t('Asked by', 'الطلب من')} {r.by?.full_name || r.by?.email || t('Admin team', 'التيم الإداري')} · {cairo(r.created_at, lang)}</span></span>
                  <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{kindTag(r.kind)}<span className="tag">{fmtEGP(r.amount, lang)}</span></span>
                </div>
                <span className="small" style={{ whiteSpace: 'pre-wrap' }}><b>{t('Reason:', 'السبب:')}</b> {r.reason}</span>
                <div className="acts"><DecideBox id={r.id} amount={r.amount} /></div>
              </div>
            ))}
          </div>
        )}
        <h3 style={{ marginTop: 22 }}>{t('Decided', 'تم البت فيها')}</h3>
        {!done?.length ? <p className="mut small">{t('Nothing yet.', 'لا يوجد شيء بعد.')}</p> : (
          <div className="tablewrap"><table className="acct">
            <thead><tr><th>{t('Member', 'العضو')}</th><th>{t('Request', 'الطلب')}</th><th>{t('Reason', 'السبب')}</th><th>{t('Decision', 'القرار')}</th></tr></thead>
            <tbody>
              {done.map((r) => (
                <tr key={r.id}>
                  <td>{who(r)}<div className="small mut">{t('Asked by', 'الطلب من')} {r.by?.full_name || r.by?.email || ''}</div></td>
                  <td>{kindTag(r.kind)} {fmtEGP(r.status === 'approved' ? (r.final_amount ?? r.amount) : r.amount, lang)}{r.status === 'approved' && r.final_amount != null && Number(r.final_amount) !== Number(r.amount) ? <div className="small mut">{t('Asked', 'المطلوب')} {fmtEGP(r.amount, lang)}</div> : null}</td>
                  <td className="small">{r.reason}</td>
                  <td>{statusTag(r.status)}{r.admin_note ? <div className="small mut">{r.admin_note}</div> : null}<div className="small mut">{r.decided_at ? cairo(r.decided_at, lang) : ''}</div></td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </div></div>
    );
  }

  // the admin team: the form and their own requests (no balances, no earnings)
  const [{ data: team }, { data: mine }] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, phone, student_code, role').in('role', ['assistant', 'manager'])
      .eq('blocked', false).is('removed_at', null).eq('is_test', !!profile.is_test).neq('id', user.id).order('full_name').limit(500),
    sb.rpc('my_pay_requests'),
  ]);
  const list = Array.isArray(mine) ? mine : [];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <h2>{t('Bonus and deduction requests', 'طلبات البونص والخصم')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Ask the admin for a bonus for good work, or a deduction for a shortfall, for a member of the scientific team or the admin team. The admin decides.', 'اطلب من المدير بونص لعمل جيد أو خصمًا لتقصير، لعضو في التيم العلمي أو التيم الإداري، والقرار للمدير.')}</p>
      <AskForm team={(team || []).map(({ id, full_name, email, phone, student_code, role }) => ({ id, full_name: full_name || '', email: email || '', phone: phone || '', student_code: student_code || '', role }))} />
      <h3 style={{ marginTop: 22 }}>{t('My requests', 'طلباتي')}</h3>
      {!list.length ? <p className="mut small">{t('No requests yet.', 'لا توجد طلبات بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Member', 'العضو')}</th><th>{t('Request', 'الطلب')}</th><th>{t('Reason', 'السبب')}</th><th>{t('Status', 'الحالة')}</th></tr></thead>
          <tbody>
            {list.map((r) => (
              <tr key={r.id}>
                <td>{r.staff_name || t('Former member', 'عضو سابق')}{r.staff_code ? <div className="small mut">{r.staff_code}</div> : null}<div className="small mut">{cairo(r.created_at, lang)}</div></td>
                <td>{kindTag(r.kind)} {fmtEGP(r.amount, lang)}</td>
                <td className="small">{r.reason}</td>
                <td>{statusTag(r.status)}{r.admin_note ? <div className="small mut">{r.admin_note}</div> : null}
                  {r.status === 'pending' && <form action={withdrawPayRequest} style={{ marginTop: 6 }}><input type="hidden" name="id" value={r.id} /><ConfirmButton msg={t('Take back this request?', 'سحب هذا الطلب؟')}>{t('Take back', 'سحب الطلب')}</ConfirmButton></form>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div></div>
  );
}
