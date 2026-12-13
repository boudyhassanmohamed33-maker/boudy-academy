import Link from 'next/link';
import { requireSalesArea } from '@/lib/auth';
import { answerInquiry, deleteInquiry } from '@/app/actions/inquiry';
import { setLead } from '@/app/actions/sales';
import ActForm from '@/components/ActForm';
import Ar from '@/components/Ar';
import { cairo } from '@/lib/util';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Visitor questions' };

const LEAD = { new: ['New lead', 'جديد'], contacted: ['Contacted', 'تم التواصل'], interested: ['Interested', 'مهتم'], joined: ['Joined', 'اشترك'], not_interested: ['Not interested', 'غير مهتم'] };
const ST = { new: ['New', '', 'جديد'], answered: ['Answered', 'ok', 'تم الرد'], closed: ['Closed', 'mut', 'مغلق'] };
const wa = (p) => `https://wa.me/2${p}`;

// Questions from visitors who have no account yet (students or parents), sent from the Contact us button.
export default async function Inquiries({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, profile } = await requireSalesArea();
  const sp = await searchParams;
  const show = ['new', 'answered', 'closed', 'all'].includes(sp?.show) ? sp.show : 'new';
  const canAnswer = ['admin', 'sales', 'manager'].includes(profile.role);
  let qy = sb.from('inquiries').select('id, name, asker, phone, email, question, lang, status, note, lead_status, ref_code, created_at, answered_at, by:profiles!inquiries_answered_by_fkey(full_name)').order('created_at', { ascending: false }).limit(300);
  if (show !== 'all') qy = qy.eq('status', show);
  const [{ data: list }, { count: fresh }] = await Promise.all([
    qy,
    sb.from('inquiries').select('id', { count: 'exact', head: true }).eq('status', 'new'),
  ]);
  const rows = list || [];
  const Tab = ({ v, children }) => <Link className={show === v ? 'on' : ''} href={`/sales/inquiries?show=${v}`}>{children}</Link>;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{t('Visitor questions', 'أسئلة الزوار')}</h2>
      <p className="small mut">{t('Students and parents without an account ask from the Contact us button on the site. Call or WhatsApp them back, then mark the question answered.', 'يسأل الطلاب وأولياء الأمور الذين ليس لديهم حساب من زر «تواصل معنا» في الموقع. اتصل بهم أو راسلهم على واتساب، ثم علّم السؤال بأنه تم الرد عليه.')} {canAnswer ? '' : t('You can look; the admin and the sales team answer.', 'يمكنك الاطلاع فقط، والرد من المدير وفريق المبيعات.')}</p>
      <nav className="seg2 tabs" aria-label={t('Filter', 'تصفية')}>
        <Tab v="new">{t('New', 'جديد')}{fresh ? ` (${fresh})` : ''}</Tab><Tab v="answered">{t('Answered', 'تم الرد')}</Tab><Tab v="closed">{t('Closed', 'مغلق')}</Tab><Tab v="all">{t('All', 'الكل')}</Tab>
      </nav>
      {!rows.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('No questions here.', 'لا توجد أسئلة هنا.')}</p></div>}
      <div className="inqs">
        {rows.map((r) => (
          <div key={r.id} className="panel inq">
            <div className="inqhead">
              <b>{r.name}</b>
              <span className="chip">{r.asker === 'parent' ? t('Parent', 'ولي أمر') : t('Student', 'طالب')}</span>
              {LEAD[r.lead_status] && r.lead_status !== 'new' && <span className={`chip ${r.lead_status === 'joined' ? 'ok' : ''}`}>{t(...LEAD[r.lead_status])}</span>}
              {r.ref_code && <span className="chip" dir="ltr">{r.ref_code}</span>}
              <span className={`chip ${ST[r.status][1]}`}>{lang === 'ar' ? ST[r.status][2] : ST[r.status][0]}</span>
              {r.lang === 'ar' && <span className="chip">{t('Arabic', 'عربي')}</span>}
              <span className="small mut" style={{ marginInlineStart: 'auto' }}>{cairo(r.created_at, lang)}</span>
            </div>
            <p className="inqq" dir="auto">{r.question}</p>
            <p className="small" style={{ margin: '6px 0' }}>
              <a href={`tel:${r.phone}`} dir="ltr">{r.phone}</a> · <a href={wa(r.phone)} target="_blank" rel="noopener noreferrer">{t('WhatsApp', 'واتساب')}</a>
              {r.email && <> · <a href={`mailto:${r.email}`} dir="ltr">{r.email}</a></>}
            </p>
            {r.status !== 'new' && <p className="small mut" style={{ margin: '4px 0' }}>{lang === 'ar' ? ST[r.status][2] : ST[r.status][0]}{r.by?.full_name ? ` ${t('by', 'بواسطة')} ${r.by.full_name}` : ''}{r.answered_at ? `، ${cairo(r.answered_at, lang)}` : ''}{r.note ? ` · ${t('Note:', 'ملاحظة:')} ${r.note}` : ''}</p>}
            {canAnswer && (
              <div className="inqact">
                <ActForm action={answerInquiry} submit={t('Save', 'حفظ')}>
                  <input type="hidden" name="id" value={r.id} />
                  <div className="row2">
                    <label className="f">{t('Status', 'الحالة')}<select name="status" defaultValue={r.status === 'new' ? 'answered' : r.status}>
                      <option value="answered">{t('Answered', 'تم الرد')}</option><option value="closed">{t('Closed', 'مغلق')}</option><option value="new">{t('New', 'جديد')}</option>
                    </select><Ar>الحالة</Ar></label>
                    <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={1000} defaultValue={r.note || ''} placeholder={t('e.g. Called, will sign up Sunday', 'مثال: تم الاتصال، سيشترك يوم الأحد')} /><Ar>ملاحظة</Ar></label>
                  </div>
                </ActForm>
                <ActForm action={setLead} submit={t('Save lead', 'حفظ حالة العميل')}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="note" value={r.note || ''} />
                  <label className="f">{t('Lead', 'العميل المحتمل')}<select name="lead" defaultValue={r.lead_status || 'new'}>
                    {Object.entries(LEAD).map(([k, v]) => <option key={k} value={k}>{t(...v)}</option>)}
                  </select></label>
                </ActForm>
                {profile.role === 'admin' && (
                  <ActForm action={deleteInquiry} submit={t('Delete', 'حذف')} btn="btn sm ghost" confirm={t('Delete this question?', 'حذف هذا السؤال؟')}><input type="hidden" name="id" value={r.id} /></ActForm>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
