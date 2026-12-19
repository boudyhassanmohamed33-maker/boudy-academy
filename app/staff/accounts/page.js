import Link from 'next/link';
import { Fragment } from 'react';
import { requireAdmin } from '@/lib/auth';
import { removeAccount, restoreAccount, deleteForever } from '@/app/actions/accounts';
import { resetDevices } from '@/app/actions/manage';
import Avatar from '@/components/Avatar';
import Ar from '@/components/Ar';
import ActForm from '@/components/ActForm';
import { cairoDate, fmtEGP } from '@/lib/util';
import PwForm from './PwForm';
import ToggleRow from './ToggleRow';
import AccountDetails from './Details';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Accounts' };

const TABS = [
  ['students', 'Students', 'الطلاب'], ['banned', 'Banned', 'المحظورون'], ['owing', 'Money owed', 'عليهم فلوس'], ['science', 'Science team', 'التيم العلمي'],
  ['teachers', 'Teachers', 'المدرسون'], ['admin', 'Admin team', 'التيم الإداري'], ['sales', 'Sales', 'المبيعات'], ['removed', 'Removed', 'المحذوفون'], ['test', 'Test accounts', 'حسابات التجربة'],
];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONE = '00000000-0000-0000-0000-000000000000';

// Admin only: every account, in separate lists, with its sign-in email.
// Passwords are kept only as hashes by Supabase, so they can't be shown; the admin sets a new one instead.
export default async function Accounts({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user } = await requireAdmin();
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp?.tab) ? sp.tab : 'students';
  const term = String(sp?.q || '').replace(/[^\p{L}\p{N}@._+\- ]/gu, '').trim().slice(0, 60);
  const page = Math.max(0, Number(sp?.p) || 0);
  // round 31: the account whose details are open under its row (one at a time)
  const openId = UUID.test(String(sp?.open || '')) ? String(sp.open) : null;

  // who owes money (display amounts the admin entered per course)
  const { data: owed } = await sb.from('student_course_payments').select('student_id, total, paid').neq('status', 'paid').limit(5000);
  const owes = {};
  (owed || []).forEach((o) => { owes[o.student_id] = (owes[o.student_id] || 0) + Math.max(0, Number(o.total) - Number(o.paid)); });

  let q = sb.from('profiles')
    .select('id, full_name, email, phone, guardian_phone, role, blocked, created_at, removed_at, avatar_path, student_code, must_id, universities(name, kind)', { count: 'exact' })
    .order(tab === 'removed' ? 'removed_at' : 'created_at', { ascending: false }).range(page * 50, page * 50 + 49);
  if (tab === 'removed') q = q.not('removed_at', 'is', null).eq('is_test', false);
  else if (tab === 'test') q = q.eq('is_test', true);
  else {
    q = q.is('removed_at', null).eq('is_test', false);
    if (tab === 'students') q = q.eq('role', 'student').eq('blocked', false);
    if (tab === 'banned') q = q.eq('role', 'student').eq('blocked', true);
    if (tab === 'owing') { const ids = Object.keys(owes).filter((k) => owes[k] > 0); q = q.eq('role', 'student').in('id', ids.length ? ids : [NONE]); }
    if (tab === 'science') q = q.eq('role', 'assistant');
    if (tab === 'teachers') q = q.eq('role', 'teacher');
    if (tab === 'admin') q = q.eq('role', 'manager');
    if (tab === 'sales') q = q.eq('role', 'sales');
  }
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%,student_code.ilike.%${term}%,must_id.ilike.%${term}%`);
  const { data: rows, count } = await q;
  const studentTab = ['students', 'banned', 'owing'].includes(tab);
  const link = (o) => `/staff/accounts?${new URLSearchParams({ tab, ...(term ? { q: term } : {}), ...(page ? { p: String(page) } : {}), ...o })}`;
  const toggle = (id) => (openId === id ? link({}) : link({ open: id }));
  const ROLE = { student: t('Student', 'طالب'), assistant: t('Scientific team', 'التيم العلمي'), teacher: t('Teacher', 'مدرس'), manager: t('Admin team', 'التيم الإداري'), sales: t('Sales', 'المبيعات') };

  return (
    <div className="band" style={{ paddingTop: 12 }}>
      <div className="wrap" style={{ maxWidth: 'none' }}>
        <h2>{t('Accounts', 'الحسابات')}</h2>
        <p className="seg tabsrow" style={{ display: 'inline-flex', flexWrap: 'wrap', marginBottom: 12 }}>
          {TABS.map(([v, en, ar]) => <Link key={v} href={`/staff/accounts?tab=${v}`} className={tab === v ? 'on' : ''} style={{ padding: '6px 12px', textDecoration: 'none' }}>{t(en, ar)}</Link>)}
        </p>
        <form className="row" style={{ display: 'flex', gap: 8, margin: '6px 0 18px', maxWidth: 560 }}>
          <input type="hidden" name="tab" value={tab} />
          <label className="f" style={{ flex: 1, margin: 0 }}>
            <input name="q" defaultValue={term} placeholder={t('Name, email, phone or student code', 'الاسم أو البريد أو الهاتف أو كود الطالب')} aria-label={t('Search', 'بحث')} />
            <Ar>ابحث بالاسم أو البريد أو الهاتف أو كود الطالب</Ar>
          </label>
          <button className="btn">{t('Search', 'بحث')}</button>
        </form>
        <p className="small mut" style={{ marginTop: -6 }}>
          {tab === 'removed' ? t('Removed accounts cannot sign in and are hidden everywhere. Their data is kept: Restore brings an account back exactly as it was. Delete permanently cannot be undone.', 'الحسابات المُزالة لا تستطيع تسجيل الدخول ومخفية في كل مكان، وبياناتها محفوظة: «استعادة» تُرجع الحساب كما كان، و«حذف نهائي» لا يمكن التراجع عنه.')
            : t('Remove hides an account and signs it out. Its data is kept and you can restore it from the Removed list.', '«إزالة» تُخفي الحساب وتُخرجه من الموقع، وتبقى بياناته محفوظة ويمكن استعادته من قائمة المُزالة.')}{' '}<b>{count || 0}</b> {count === 1 ? t('account', 'حساب') : t('accounts', 'حسابات')}.
        </p>
        <div className="tablewrap card" style={{ padding: 0 }}>
          <table className="acct">
            <thead><tr>
              <th>{t('Name', 'الاسم')}</th><th>{t('Sign-in email', 'بريد تسجيل الدخول')}</th><th>{t('Code', 'الكود')}</th><th>{t('Mobile', 'الهاتف')}</th>
              <th>{studentTab ? t('Track', 'المسار') : t('Job', 'الوظيفة')}</th>
              <th>{tab === 'owing' ? t('Owes', 'المتبقي عليه') : tab === 'removed' ? t('Removed', 'تاريخ الإزالة') : t('Joined', 'تاريخ التسجيل')}</th>
              {tab !== 'removed' && <th>{t('New password', 'كلمة مرور جديدة')}<Ar>أدخل كلمة مرور جديدة ثم أبلغ بها صاحب الحساب</Ar></th>}
              <th></th>
            </tr></thead>
            <tbody>
              {!rows?.length && <tr><td colSpan={8} className="mut">{t('No accounts here.', 'لا توجد حسابات هنا.')}</td></tr>}
              {(rows || []).map((r) => (<Fragment key={r.id}>
                <ToggleRow href={toggle(r.id)} open={openId === r.id}>
                  <td><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={r.id} path={r.avatar_path} name={r.full_name} size={36} />
                    <b>{r.full_name || '—'}</b>
                    <Link className="acc-chev" href={toggle(r.id)} scroll={false} aria-expanded={openId === r.id} aria-label={openId === r.id ? t('Hide the details', 'إخفاء التفاصيل') : t('Show the details', 'عرض التفاصيل')}>{openId === r.id ? '▴' : '▾'}</Link></span></td>
                  <td dir="ltr">{r.email}</td>
                  <td dir="ltr"><code>{r.student_code || '—'}</code></td>
                  <td dir="ltr">{r.phone || '—'}{r.guardian_phone && <div className="small mut">{t('Guardian', 'ولي الأمر')} {r.guardian_phone}</div>}</td>
                  <td>{r.role === 'student' ? (r.universities?.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : r.universities?.name || '—') : ROLE[r.role] || r.role}
                    {r.blocked && !r.removed_at && <> <span className="tag bad">{r.role === 'student' ? t('Banned', 'محظور') : t('Suspended', 'موقوف')}</span></>}</td>
                  <td className="small">{tab === 'owing' ? <b>{fmtEGP(owes[r.id] || 0, lang)}</b> : cairoDate(tab === 'removed' ? r.removed_at : r.created_at, lang)}</td>
                  {tab !== 'removed' && <td><PwForm id={r.id} /></td>}
                  <td>
                    {r.role === 'student' && !r.removed_at && (
                      <ActForm action={resetDevices} submit={t('Reset devices', 'إعادة ضبط الأجهزة')} btn="btn sm ghost" className="pw" style={{ marginBottom: 6 }}
                        confirm={t(`Reset all devices of ${r.full_name || r.email}? Every device is cleared and they are signed out, then they sign in again and the new devices are counted from zero.`, `إعادة ضبط كل أجهزة ${r.full_name || r.email}؟ ستُمسح كل الأجهزة المسجلة ويخرج من الموقع، ثم يسجل الدخول من جديد وتُحسب الأجهزة من الصفر.`)}>
                        <input type="hidden" name="student_id" value={r.id} />
                      </ActForm>
                    )}
                    {r.role === 'admin' || r.id === user.id ? null : tab !== 'removed' ? (
                      <ActForm action={removeAccount} submit={t('Remove', 'إزالة')} btn="btn sm del" className="pw"
                        confirm={t(`Remove ${r.full_name || r.email}? They are signed out and hidden. Their data is kept and you can restore them later.`, `إزالة ${r.full_name || r.email}؟ سيخرج من الموقع ويُخفى، وتبقى بياناته محفوظة ويمكن استعادته لاحقًا.`)}>
                        <input type="hidden" name="id" value={r.id} />
                      </ActForm>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 230 }}>
                        <ActForm action={restoreAccount} submit={t('Restore', 'استعادة')} btn="btn sm" className="pw" confirm={t(`Bring back ${r.full_name || r.email} as before?`, `استعادة ${r.full_name || r.email} كما كان؟`)}>
                          <input type="hidden" name="id" value={r.id} />
                        </ActForm>
                        <details>
                          <summary className="small" style={{ color: 'var(--bad)', cursor: 'pointer' }}>{t('Delete permanently', 'حذف نهائي')}</summary>
                          <ActForm action={deleteForever} submit={t('Delete forever', 'حذف نهائي')} btn="btn sm del"
                            confirm={r.role === 'student'
                              ? t('Delete this student and ALL their data (courses, chats, exams, payments, devices, photos)? This cannot be undone.', 'حذف هذا الطالب وكل بياناته (الكورسات والمحادثات والامتحانات والمدفوعات والأجهزة والصور)؟ لا يمكن التراجع عن هذا.')
                              : t('Delete this team login? Their past chat replies stay, shown as a former team member. This cannot be undone.', 'حذف حساب عضو الفريق هذا؟ تبقى ردوده السابقة باسم عضو سابق. لا يمكن التراجع عن هذا.')}>
                            <input type="hidden" name="id" value={r.id} />
                            <label className="f small" style={{ margin: '6px 0' }}>{t('Type the email to confirm', 'اكتب البريد للتأكيد')}<input name="confirm" autoComplete="off" dir="ltr" placeholder={r.email} required /></label>
                          </ActForm>
                        </details>
                      </div>
                    )}
                  </td>
                </ToggleRow>
                {openId === r.id && (
                  <tr className="acc-details"><td colSpan={8}>
                    <AccountDetails sb={sb} id={r.id} lang={lang} t={t} />
                  </td></tr>
                )}
              </Fragment>))}
            </tbody>
          </table>
        </div>
        {(count || 0) > 50 && (
          <p style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            {page > 0 && <Link className="btn sm ghost" href={link({ p: page - 1 })}>{t('‹ Previous', '‹ السابق')}</Link>}
            {(page + 1) * 50 < count && <Link className="btn sm ghost" href={link({ p: page + 1 })}>{t('Next ›', 'التالي ›')}</Link>}
          </p>
        )}
      </div>
    </div>
  );
}
