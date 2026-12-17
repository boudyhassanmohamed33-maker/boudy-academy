import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo, cairoDate, fmtEGP } from '@/lib/util';
import TaskCard from './TaskCard';
import SwitchedJobs from './Jobs';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My tasks' };

// "My tasks" for every team member: the tasks the admin gave this person only, the finished ones with their
// amounts and review, and what has been paid. An assistant's ongoing switched-on jobs stay below.
export default async function MyTasks({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  if (!['assistant', 'manager', 'teacher', 'admin'].includes(profile.role)) notFound();
  const sp = await searchParams;
  const [{ data: tasks }, { data: bal }, { data: payouts }, { data: adjust }, { data: sess }] = await Promise.all([
    sb.rpc('my_tasks'),
    sb.rpc('staff_balance', { p_staff: user.id }),
    sb.from('pay_ledger').select('id, amount, note, created_at').eq('staff_id', user.id).eq('kind', 'payout').order('created_at', { ascending: false }).limit(12),
    sb.from('pay_ledger').select('id, kind, amount, note, created_at').eq('staff_id', user.id).in('kind', ['wage', 'bonus', 'deduction', 'advance']).is('task_id', null).order('created_at', { ascending: false }).limit(30),
    // a scientific assistant's finished chat sessions (the amount shows only after the session is closed)
    profile.role === 'assistant' ? sb.from('pay_ledger').select('id, kind, amount, created_at').eq('staff_id', user.id).in('kind', ['session', 'late', 'noreply']).order('created_at', { ascending: false }).limit(30) : { data: [] },
  ]);
  const list = Array.isArray(tasks) ? tasks : [];
  const now = Date.now();
  const open = list.filter((x) => x.status === 'open' || x.status === 'returned');
  const later = open.filter((x) => new Date(x.starts_at).getTime() > now);
  const current = open.filter((x) => new Date(x.starts_at).getTime() <= now);
  const finished = list.filter((x) => x.status === 'done' || x.status === 'approved');
  const whenOf = (x) => {
    if (!x.due_at) return null;
    const late = new Date(x.due_at).getTime() < now;
    return { late, text: late ? t(`Was due ${cairo(x.due_at, lang)}`, `كان موعدها ${cairo(x.due_at, lang)}`) : t(`Due ${cairo(x.due_at, lang)}`, `الموعد النهائي ${cairo(x.due_at, lang)}`) };
  };
  const balance = Number(bal || 0);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{t('My tasks', 'مهامي')}</h2>
        {profile.role === 'admin' && <Link className="btn sm dark" href="/staff/work">{t('Assign tasks', 'إسناد المهام')}</Link>}
      </div>
      <div className="minicounts" style={{ marginTop: 12 }}>
        <span><b>{current.length}</b><span>{t('To do now', 'مطلوبة الآن')}</span></span>
        <span><b>{finished.length}</b><span>{t('Finished', 'منجزة')}</span></span>
        <span><b dir="ltr">{balance < 0 ? '− ' : ''}{fmtEGP(Math.abs(balance), lang)}</b><span>{t('Amount due to you', 'المستحق لك')}</span></span>
      </div>

      <h3 style={{ marginTop: 22 }}>{t('To do', 'المطلوب')}</h3>
      {current.length ? <div className="tasklist">{current.map((x) => <TaskCard key={x.id} task={x} when={whenOf(x)} />)}</div>
        : <p className="mut small">{t('No tasks right now. New tasks from the admin appear here, and only you see them.', 'لا توجد مهام الآن. المهام الجديدة من المدير تظهر هنا، ولا يراها غيرك.')}</p>}
      {later.length > 0 && (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Coming up', 'مهام قادمة')}</h3>
          <div className="tasklist">
            {later.map((x) => (
              <div className="taskcard soon" key={x.id}>
                <b>{x.title}</b>
                <span className="small mut">{t('Starts', 'تبدأ')} {cairo(x.starts_at, lang)}{x.due_at ? ` · ${t('ends', 'تنتهي')} ${cairo(x.due_at, lang)}` : ''}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <h3 style={{ marginTop: 22 }}>{t('Finished tasks', 'المهام المنجزة')}</h3>
      {!finished.length ? <p className="mut small">{t('Nothing finished yet.', 'لا توجد مهام منجزة بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Task', 'المهمة')}</th><th>{t('Finished', 'تاريخ الإنجاز')}</th><th>{t('Timing', 'الالتزام بالموعد')}</th><th>{t('Review', 'المراجعة')}</th><th>{t('Amount', 'المبلغ')}</th></tr></thead>
          <tbody>
            {finished.map((x) => (
              <tr key={x.id}>
                <td>{x.title}</td>
                <td>{x.done_at ? cairo(x.done_at, lang) : ''}</td>
                <td>{x.due_at ? (x.late ? <span className="tag bad">{t('Late', 'متأخرة')}</span> : <span className="tag ok">{t('On time', 'في الموعد')}</span>) : '—'}</td>
                <td>{x.status === 'approved' ? <span className="tag ok">{t('Accepted', 'مقبولة')}</span> : <span className="tag">{t('Waiting for review', 'بانتظار المراجعة')}</span>}{x.review_note ? <div className="small mut">{x.review_note}</div> : null}</td>
                <td><b>{Number(x.amount) > 0 ? fmtEGP(x.amount, lang) : '—'}</b></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}

      {sess?.length > 0 && (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Chat sessions', 'جلسات المحادثة')}</h3>
          <div className="tablewrap"><table className="acct">
            <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Amount', 'المبلغ')}</th></tr></thead>
            <tbody>
              {sess.map((a) => (
                <tr key={a.id}><td>{cairo(a.created_at, lang)}</td>
                  <td><b dir="ltr">{a.kind === 'session' ? '+' : '−'} {fmtEGP(a.amount, lang)}</b> <span className={`tag ${a.kind === 'session' ? 'ok' : 'bad'}`}>{a.kind === 'session' ? t('Session closed', 'جلسة منتهية') : a.kind === 'late' ? t('Late reply', 'رد متأخر') : t('Closed without a reply', 'أُنهيت بلا رد')}</span></td></tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      {adjust?.length > 0 && (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Pay, bonuses, deductions and advances', 'القبض والمكافآت والخصومات والسلف')}</h3>
          <div className="tablewrap"><table className="acct">
            <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Amount', 'المبلغ')}</th><th>{t('Reason', 'السبب')}</th></tr></thead>
            <tbody>
              {adjust.map((a) => (
                <tr key={a.id}><td>{cairoDate(a.created_at, lang)}</td>
                  <td><b dir="ltr">{['bonus', 'wage'].includes(a.kind) ? '+' : '−'} {fmtEGP(a.amount, lang)}</b> <span className={`tag ${['bonus', 'wage'].includes(a.kind) ? 'ok' : a.kind === 'advance' ? 'or' : 'bad'}`}>{{ wage: t('Pay', 'قبض'), bonus: t('Bonus', 'مكافأة'), deduction: t('Deduction', 'خصم'), advance: t('Advance', 'سلفة') }[a.kind]}</span></td>
                  <td>{a.note || '—'}</td></tr>
              ))}
            </tbody>
          </table></div>
        </>
      )}

      <h3 style={{ marginTop: 22 }}>{t('Payouts received', 'المبالغ المستلمة')}</h3>
      {!payouts?.length ? <p className="mut small">{t('No payouts recorded yet.', 'لم تُسجل مبالغ مستلمة بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Amount received', 'المبلغ المستلم')}</th><th>{t('Note', 'ملاحظة')}</th></tr></thead>
          <tbody>
            {payouts.map((p) => (
              <tr key={p.id}><td>{cairoDate(p.created_at, lang)}</td><td><b>{fmtEGP(p.amount, lang)}</b> <span className="tag ok">{t('Paid', 'تم الصرف')}</span></td><td>{p.note || ''}</td></tr>
            ))}
          </tbody>
        </table></div>
      )}

      {profile.role === 'assistant' && <SwitchedJobs sp={sp} />}
    </div></div>
  );
}
