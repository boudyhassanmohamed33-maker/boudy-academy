import { requireAdminOrManager } from '@/lib/auth';
import RequestGuide from '@/components/RequestGuide';
import { decideRequest, withdrawRequest } from '@/app/actions/approvals';
import { REQUEST_KINDS } from '@/lib/requests';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Approvals' };

// The admin: requests from the admin team, approved or rejected one by one.
// An admin-team member: their own requests, and they can take back one that is still waiting.
export default async function Approvals() {
  const { lang, t } = await getT();
  const { sb, profile } = await requireAdminOrManager();
  const admin = profile.role === 'admin';
  const base = () => sb.from('change_requests').select('id, kind, summary, status, note, created_at, decided_at, by:profiles!change_requests_requested_by_fkey(id, full_name, avatar_path)');
  const [{ data: pending }, { data: done }] = await Promise.all([
    base().eq('status', 'pending').order('created_at').limit(200),
    base().neq('status', 'pending').order('decided_at', { ascending: false }).limit(40),
  ]);
  const Row = ({ r, children }) => (
    <div className="req">
      <Avatar id={r.by?.id} path={r.by?.avatar_path} name={r.by?.full_name} size={40} />
      <div className="body">
        <span className="small mut">{r.by?.full_name || t('Admin team', 'التيم الإداري')} · {REQUEST_KINDS[r.kind] || r.kind} · {cairo(r.created_at, lang)}</span>
        <b>{r.summary}</b>
        {r.note && <span className="small mut">{r.note}</span>}
      </div>
      {children}
    </div>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{admin ? t('Approvals', 'الموافقات') : t('My requests', 'طلباتي')}</h2>
      {!admin && <RequestGuide kind="approvals" />}
      <p className="small mut">{admin
        ? t('Changes asked for by the admin team. Nothing changes until you approve it.', 'تغييرات طلبها التيم الإداري. لا يتغير شيء حتى توافق عليه.')
        : t('Your changes wait here until the admin approves them.', 'تنتظر تغييراتك هنا حتى يوافق عليها المدير.')}</p>
      <Ar>{admin ? 'طلبات التيم الإداري. لا يتم أي تغيير قبل موافقتك.' : 'تنتظر طلباتك هنا حتى يوافق عليها المدير.'}</Ar>
      <h3>Waiting ({pending?.length || 0})</h3>
      {!pending?.length && <p className="mut">{t('Nothing is waiting.', 'لا يوجد شيء في الانتظار.')}</p>}
      <div className="reqs">
        {(pending || []).map((r) => (
          <Row key={r.id} r={r}>
            {admin ? (
              <form action={decideRequest} className="reqact">
                <input type="hidden" name="id" value={r.id} />
                <input name="note" maxLength={300} placeholder={t('Note (optional)', 'ملاحظة (اختياري)')} aria-label={t('Note', 'ملاحظة')} />
                <span style={{ display: 'flex', gap: 6 }}>
                  <button className="btn sm" name="decision" value="approve">{t('Approve', 'موافقة')}</button>
                  <button className="btn sm del" name="decision" value="reject">{t('Reject', 'رفض')}</button>
                </span>
              </form>
            ) : (
              <form action={withdrawRequest}><input type="hidden" name="id" value={r.id} /><button className="btn sm ghost" style={{ color: 'var(--ink)' }}>{t('Take back', 'سحب الطلب')}</button></form>
            )}
          </Row>
        ))}
      </div>
      <h3 style={{ marginTop: 28 }}>{t('Decided', 'تم البت فيها')}</h3>
      {!done?.length && <p className="mut">{t('Nothing yet.', 'لا يوجد شيء بعد.')}</p>}
      <div className="reqs">
        {(done || []).map((r) => (
          <Row key={r.id} r={r}>
            <span className={`tag ${r.status === 'approved' ? 'ok' : 'bad'}`}>{r.status === 'approved' ? 'Approved' : 'Rejected'}</span>
          </Row>
        ))}
      </div>
    </div></div>
  );
}
