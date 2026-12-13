import Link from 'next/link';
import { requireSalesArea } from '@/lib/auth';
import { answerInquiry, deleteInquiry } from '@/app/actions/inquiry';
import ActForm from '@/components/ActForm';
import Ar from '@/components/Ar';
import { cairo } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visitor questions' };

const ST = { new: ['New', ''], answered: ['Answered', 'ok'], closed: ['Closed', 'mut'] };
const wa = (p) => `https://wa.me/2${p}`;

// Questions from visitors who have no account yet (students or parents), sent from the Contact us button.
export default async function Inquiries({ searchParams }) {
  const { sb, profile } = await requireSalesArea();
  const sp = await searchParams;
  const show = ['new', 'answered', 'closed', 'all'].includes(sp?.show) ? sp.show : 'new';
  const canAnswer = profile.role === 'admin' || profile.role === 'sales';
  let qy = sb.from('inquiries').select('id, name, asker, phone, email, question, lang, status, note, created_at, answered_at, by:profiles!inquiries_answered_by_fkey(full_name)').order('created_at', { ascending: false }).limit(300);
  if (show !== 'all') qy = qy.eq('status', show);
  const [{ data: list }, { count: fresh }] = await Promise.all([
    qy,
    sb.from('inquiries').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);
  const rows = list || [];
  const Tab = ({ v, children }) => <Link className={show === v ? 'on' : ''} href={`/sales/inquiries?show=${v}`}>{children}</Link>;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>Visitor questions</h2>
      <p className="small mut">Students and parents without an account ask from the Contact us button on the site. Call or WhatsApp them back, then mark the question answered. {canAnswer ? '' : 'You can look; the admin and the sales team answer.'}</p>
      <nav className="seg2 tabs" aria-label="Filter">
        <Tab v="new">New{fresh ? ` (${fresh})` : ''}</Tab><Tab v="answered">Answered</Tab><Tab v="closed">Closed</Tab><Tab v="all">All</Tab>
      </nav>
      {!rows.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>No questions here.</p></div>}
      <div className="inqs">
        {rows.map((r) => (
          <div key={r.id} className="panel inq">
            <div className="inqhead">
              <b>{r.name}</b>
              <span className="chip">{r.asker === 'parent' ? 'Parent' : 'Student'}</span>
              <span className={`chip ${ST[r.status][1]}`}>{ST[r.status][0]}</span>
              {r.lang === 'ar' && <span className="chip">Arabic</span>}
              <span className="small mut" style={{ marginInlineStart: 'auto' }}>{cairo(r.created_at)}</span>
            </div>
            <p className="inqq" dir="auto">{r.question}</p>
            <p className="small" style={{ margin: '6px 0' }}>
              <a href={`tel:${r.phone}`} dir="ltr">{r.phone}</a> · <a href={wa(r.phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
              {r.email && <> · <a href={`mailto:${r.email}`} dir="ltr">{r.email}</a></>}
            </p>
            {r.status !== 'new' && <p className="small mut" style={{ margin: '4px 0' }}>{ST[r.status][0]}{r.by?.full_name ? ` by ${r.by.full_name}` : ''}{r.answered_at ? `, ${cairo(r.answered_at)}` : ''}{r.note ? ` · Note: ${r.note}` : ''}</p>}
            {canAnswer && (
              <div className="inqact">
                <ActForm action={answerInquiry} submit="Save">
                  <input type="hidden" name="id" value={r.id} />
                  <div className="row2">
                    <label className="f">Status<select name="status" defaultValue={r.status === 'new' ? 'answered' : r.status}>
                      <option value="answered">Answered</option><option value="closed">Closed</option><option value="new">New</option>
                    </select><Ar>الحالة</Ar></label>
                    <label className="f">Note <small>Optional</small><input name="note" maxLength={1000} defaultValue={r.note || ''} placeholder="e.g. Called, will sign up Sunday" /><Ar>ملاحظة</Ar></label>
                  </div>
                </ActForm>
                {profile.role === 'admin' && (
                  <ActForm action={deleteInquiry} submit="Delete" btn="btn sm ghost" confirm="Delete this question?"><input type="hidden" name="id" value={r.id} /></ActForm>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
