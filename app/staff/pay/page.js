import Link from 'next/link';
import ListFilter from '@/components/ListFilter';
import { findText } from '@/lib/find';
import { roleLabel } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { savePayRules, saveStaffPrice, addAdjustment, deleteAdjustment, payOut } from '@/app/actions/accounts';
import { fmtEGP, cairo, cairoDate } from '@/lib/util';
import ActForm from '@/components/ActForm';
import Avatar from '@/components/Avatar';
import Ar from '@/components/Ar';
import ConfirmButton from '@/components/Confirm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Team pay' };

const LABEL = { session: 'Session', late: 'Late reply', noreply: 'No reply', bonus: 'Bonus', deduction: 'Deduction', payout: 'Paid out', wage: 'Pay', advance: 'Advance' };
const LABEL_AR = { session: 'جلسة', late: 'رد متأخر', noreply: 'بلا رد', bonus: 'مكافأة', deduction: 'خصم', payout: 'تم الصرف', wage: 'قبض', advance: 'سلفة' };
const PLUS = { session: true, bonus: true, wage: true };
const HAND = ['wage', 'bonus', 'deduction', 'advance'];
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const mins = (m, ar) => { m = Number(m) || 0; return m >= 60 ? (ar ? `${Math.floor(m / 60)} س ${m % 60} د` : `${Math.floor(m / 60)} h ${m % 60} min`) : (ar ? `${m} د` : `${m} min`); };
const secs = (s, ar) => (s == null ? '—' : s >= 60 ? (ar ? `${Math.floor(s / 60)} د ${s % 60} ث` : `${Math.floor(s / 60)} min ${s % 60} s`) : (ar ? `${s} ث` : `${s} s`));

// Team pay. Scientific assistants: chat sessions (one price per finished session, set by the admin), tasks, bonuses.
// Admin assistants: tasks, bonuses and deductions only (no session price). Teachers are paid by a share of what
// students pay (Finances), so they show here only when they have task amounts or bonuses.
// "Record the payout" saves what was handed over and takes it off the balance.
// Only the admin sees this page; every member sees their own pay on My tasks.
export default async function Pay({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  const sp = await searchParams;
  const admin = profile.role === 'admin';
  const boss = admin;
  // money is the admin's alone: the admin team and the scientific team see their own pay on My tasks only
  if (!admin) notFound();

  const { count: pendingReqs } = await sb.from('pay_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending');
  const { data: people } = boss
    ? await sb.from('profiles').select('id, full_name, email, phone, student_code, avatar_path, blocked, role, staff_track').in('role', ['assistant', 'manager', 'teacher']).is('removed_at', null).eq('is_test', false).order('full_name')
    : { data: null };
  // teachers only when they have task amounts or bonuses here
  const tIds = (people || []).filter((p) => p.role === 'teacher').map((p) => p.id);
  const { data: tLed } = tIds.length ? await sb.from('pay_ledger').select('staff_id').in('staff_id', tIds).limit(5000) : { data: [] };
  const tWith = new Set((tLed || []).map((x) => x.staff_id));
  const GROUPS = [['assistant', t('Scientific team', 'التيم العلمي')], ['manager', t('Admin team', 'التيم الإداري')], ['teacher', t('Teachers (tasks only)', 'مدرسون (مهام فقط)')]];
  const assistants = GROUPS.flatMap(([r]) => (people || []).filter((p) => p.role === r && (r !== 'teacher' || tWith.has(p.id))));
  const who = boss ? ((assistants || []).find((a) => a.id === sp?.who) || (assistants || [])[0] || null) : { id: user.id, full_name: profile.full_name, avatar_path: profile.avatar_path };
  const today = cairoToday();
  const from = day(sp?.from) || today.slice(0, 8) + '01';
  const to = day(sp?.to) || today;
  const fromTs = new Date(`${from}T00:00:00+02:00`).toISOString();
  const toTs = new Date(new Date(`${to}T00:00:00+02:00`).getTime() + 864e5).toISOString();

  const [{ data: rules }, earn, lines, own] = await Promise.all([
    sb.from('assistant_pay_rules').select('*').eq('id', true).maybeSingle(),
    who ? sb.rpc('assistant_earnings', { p_staff: who.id, p_from: fromTs, p_to: toTs }) : { data: null },
    who ? sb.from('pay_ledger').select('id, kind, amount, note, chat_id, task_id, created_at').eq('staff_id', who.id).order('created_at', { ascending: false }).limit(150) : { data: [] },
    who ? sb.from('staff_permissions').select('session_price').eq('staff_id', who.id).maybeSingle() : { data: null },
  ]);
  const e = earn?.data?.[0] || {};
  const payouts = (lines?.data || []).filter((l) => l.kind === 'payout');
  const chat = who?.role === 'assistant' || (!boss && profile.role === 'assistant');
  const q = (o) => `/staff/pay?${new URLSearchParams({ ...(who && boss ? { who: who.id } : {}), from, to, ...o })}`;

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{boss ? t('Team pay', 'مستحقات الفريق') : t('My earnings', 'أرباحي')}</h2>
        <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/pay-requests">{t('Bonus and deduction requests', 'طلبات البونص والخصم')}{pendingReqs ? <span className="tag or" style={{ marginInlineStart: 6 }}>{pendingReqs}</span> : null}</Link>
      </div>
      {boss && <p className="small mut" style={{ marginTop: 0 }}>{t('The scientific team is paid per chat session, plus tasks and bonuses. The admin team gets the pay you set directly («Pay»), plus tasks and bonuses. Teachers are paid by a share of what students pay, on Finances. A task amount is added when you accept the finished task and set its amount. Recording a payout takes it off the balance; you can pay all of it or part of it. Each member sees their own pay on My tasks.', 'التيم العلمي يُحاسَب بالجلسة مع المهام والمكافآت. التيم الإداري يأخذ القبض الذي تكتبه مباشرة «قبض» مع المهام والمكافآت. المدرس يُحاسَب بنسبة مما يدفعه الطلاب في صفحة «المعاملات المالية». مبلغ المهمة يُضاف عند قبول المهمة المنجزة وتحديد مبلغها. تسجيل الصرف يُخصم من الرصيد، ويمكنك صرف الرصيد كله أو جزء منه. يرى كل عضو مستحقاته في صفحة «مهامي».')}</p>}

      {!chat && who && (
        <div className="panel payrule">
          <b>{who.role === 'teacher' ? t('Teacher: tasks and bonuses', 'المدرس: المهام والمكافآت') : t('Admin team pay', 'مستحقات التيم الإداري')}</b>
          <p className="small" style={{ margin: '6px 0 0' }}>{who.role === 'teacher'
            ? t('Only task amounts, bonuses and deductions are here. The teacher\'s share of what students pay is on Finances.', 'هنا مبالغ المهام والمكافآت والخصومات فقط. نصيب المدرس مما يدفعه الطلاب في صفحة «المعاملات المالية».')
            : t('No session price. You set their pay directly with «Pay» below, and add a bonus for a task when you like. Balance = pay + bonuses + accepted task amounts − deductions − advances − payouts. An advance can take it below zero. They see the same on My tasks.', 'لا يُحسب له سعر جلسات. تكتب قبضه مباشرة من «قبض» بالأسفل، وتضيف مكافأة على أي مهمة حسب رغبتك. الرصيد = القبض + المكافآت + مبالغ المهام المقبولة − الخصومات − السلف − ما تم صرفه، وقد تجعله السلفة بالسالب. ويرى ذلك في صفحة «مهامي».')}</p>
        </div>
      )}

      {chat && <div className="panel payrule">
        <b>{t('How pay works', 'كيف يُحسب الأجر')}</b>
        <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
          <li>{t('Each chat session the scientific team member answers and then closes earns', 'كل جلسة محادثة يرد عليها التيم العلمي ثم ينهيها تُحسب له بـ')}{' '}<b>{fmtEGP(admin ? (rules?.session_price ?? 0) : (e.price ?? 0), lang)}</b>{admin ? t(' (the general price; a team member can have their own price below)', ' (السعر العام، ويمكن تحديد سعر جلسة خاص لأي عضو بالأسفل)') : ''}. {t('The team member sees the amount only after closing the session.', 'ولا يرى العضو المبلغ إلا بعد إنهاء الجلسة.')}</li>
          <li>{t('Reply within', 'الرد خلال')}{' '}<b>{rules?.late_minutes ?? 2} {t('minutes', 'دقيقة')}</b>{' '}{t("of the student's message.", 'من رسالة الطالب.')}{Number(rules?.late_deduction) > 0 && <>{' '}{t('A later reply takes off', 'الرد المتأخر يخصم')}{' '}<b>{fmtEGP(rules.late_deduction, lang)}</b>.</>}</li>
          {Number(rules?.noreply_deduction) > 0 && <li>{t('Closing a session while a question has no reply takes off', 'إنهاء جلسة بها سؤال بلا رد يخصم')}{' '}<b>{fmtEGP(rules.noreply_deduction, lang)}</b>.</li>}
          <li>{t('A new price counts only for sessions after the change. Earlier sessions keep their price.', 'السعر الجديد يُحسب فقط للجلسات بعد التغيير، والجلسات السابقة تحتفظ بسعرها.')}</li>
        </ul>
        <Ar>كل جلسة يُنهيها عضو التيم بعد الرد عليها تُحسب له. الرد المتأخر أو إنهاء الجلسة بدون رد قد يُخصم.</Ar>
      </div>}

      <div className="two" style={{ marginTop: 16 }}>
        <div>
          {boss && (
            <div className="panel">
              <b>{t('Team members', 'أعضاء الفريق')}</b>
              {!assistants?.length ? <p className="mut">{t('No team members yet. Add them on the Team page.', 'لا يوجد أعضاء فريق بعد. أضفهم من صفحة الفريق.')}</p> : (
                <ListFilter placeholder={t('Find by code, email, mobile or name', 'ابحث بالكود أو البريد أو الرقم أو الاسم')} empty={t('No one matches.', 'لا يوجد أحد بهذا البحث.')}>
                <div className="chatlist" style={{ marginTop: 8 }}>
                  {assistants.map((a, i) => (<span key={a.id} style={{ display: 'contents' }}>
                    {(i === 0 || assistants[i - 1].role !== a.role) && <span className="small mut" style={{ fontWeight: 700, margin: '6px 4px 2px' }}>{GROUPS.find(([r]) => r === a.role)?.[1]}</span>}
                    <Link key={a.id} data-find={findText(a.full_name, a.email, a.student_code, a.phone)} className={`chatrow ${who?.id === a.id ? 'on' : ''}`} href={`/staff/pay?who=${a.id}&from=${from}&to=${to}`}>
                      <Avatar id={a.id} path={a.avatar_path} name={a.full_name} size={36} />
                      <span className="body"><b>{a.full_name || a.email}</b><span className="small mut" style={{ display: 'block' }}>{roleLabel(a, lang)}</span>{a.blocked && <span className="tag bad" style={{ marginInlineStart: 6 }}>{t('Suspended', 'موقوف')}</span>}</span>
                    </Link>
                  </span>))}
                </div>
                </ListFilter>
              )}
            </div>
          )}
          {admin && (
            <div className="panel" style={{ marginTop: 16 }}>
              <b>{t('Chat session rules (scientific team)', 'قواعد جلسات المحادثة (التيم العلمي)')}</b>
              <ActForm key={`rules-${rules?.session_price}-${rules?.late_minutes}-${rules?.late_deduction}-${rules?.noreply_deduction}`} action={savePayRules}>
                <div className="row2">
                  <label className="f">{t('Price per session (EGP)', 'سعر الجلسة (جنيه)')}<input name="session_price" inputMode="decimal" defaultValue={rules?.session_price ?? 10} /><Ar>سعر الجلسة الافتراضي</Ar></label>
                  <label className="f">{t('Late after (minutes)', 'يُعد متأخرًا بعد (دقائق)')}<input name="late_minutes" inputMode="numeric" defaultValue={rules?.late_minutes ?? 2} /><Ar>يُعتبر الرد متأخرًا بعد</Ar></label>
                </div>
                <div className="row2">
                  <label className="f">{t('Deduction for a late reply (EGP)', 'خصم الرد المتأخر (جنيه)')}<input name="late_deduction" inputMode="decimal" defaultValue={rules?.late_deduction ?? 0} /><Ar>0 = بدون خصم</Ar></label>
                  <label className="f">{t('Deduction for no reply (EGP)', 'خصم عدم الرد (جنيه)')}<input name="noreply_deduction" inputMode="decimal" defaultValue={rules?.noreply_deduction ?? 0} /><Ar>عند إغلاق الجلسة بدون رد</Ar></label>
                </div>
              </ActForm>
            </div>
          )}
        </div>

        <div>
          {!who ? <p className="panel mut">{t('No team member selected.', 'لم يتم اختيار عضو فريق.')}</p> : (
            <>
              <div className="panel">
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                  <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={who.id} path={who.avatar_path} name={who.full_name} size={48} /><b>{who.full_name}</b></span>
                  {boss && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/review?who=${who.id}`}>{t('Review chats', 'مراجعة المحادثات')}</Link>}
                </div>
                <div className="paynums">
                  <div><small>{t('Balance now', 'الرصيد الحالي')}</small><b className={Number(e.balance ?? 0) < 0 ? 'neg' : ''} dir="ltr">{Number(e.balance ?? 0) < 0 ? '− ' : ''}{fmtEGP(Math.abs(Number(e.balance ?? 0)), lang)}</b></div>
                  <div><small>{t('Earned in total', 'إجمالي المكتسب')}</small><b>{fmtEGP(e.total_earned ?? 0, lang)}</b></div>
                  <div><small>{t('Paid in total', 'إجمالي المدفوع')}</small><b>{fmtEGP(e.total_paid ?? 0, lang)}</b></div>
                  <div><small>{t('Payouts', 'المدفوعات')}</small><b>{e.payouts ?? 0}</b></div>
                </div>
                {chat && <p className="small mut" style={{ margin: 0 }}>{t('Session price for this team member now:', 'سعر الجلسة لهذا العضو الآن:')}{' '}<b>{fmtEGP(e.price ?? 0, lang)}</b>{' '}
                  {admin && (own?.data?.session_price == null
                    ? <span className="tag">{t('General price', 'السعر العام')}</span>
                    : <span className="tag or">{t(`Own price · general is ${fmtEGP(rules?.session_price ?? 0, lang)}`, `سعر خاص · السعر العام ${fmtEGP(rules?.session_price ?? 0, lang)}`)}</span>)}</p>}
                {admin && (
                  <div className="row2" style={{ marginTop: 10, alignItems: 'end' }}>
                    {chat && <ActForm key={`price-${who.id}-${own?.data?.session_price ?? 'g'}`} action={saveStaffPrice} className="inline-f" submit={t('Save price', 'حفظ السعر')}>
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>{t('Session price for this team member (EGP)', 'سعر جلسة خاص بهذا العضو (جنيه)')}<input name="session_price" inputMode="decimal" defaultValue={own?.data?.session_price ?? ''} placeholder={`${t('Empty = general', 'فارغ = العام')} (${rules?.session_price ?? 10})`} />
                        <span className="small mut">{t('Leave it empty to use the general price. The team member does not see prices before closing a session.', 'اتركه فارغًا ليُطبَّق السعر العام. لا يرى عضو التيم الأسعار قبل إنهاء الجلسة.')}</span></label>
                    </ActForm>}
                    {Number(e.balance ?? 0) > 0 ? <ActForm key={`pay-${who.id}-${e.balance}`} action={payOut} submit={t('Record the payout', 'تسجيل الصرف')} btn="btn sm dark"
                      confirm={t(`Record this payout to ${who.full_name || ''}?`, `تسجيل صرف هذا المبلغ إلى ${who.full_name || ''}؟`)}>
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>{t('Amount paid now (EGP)', 'المبلغ المصروف الآن (جنيه)')}
                        <input name="amount" type="number" min="1" max={Number(e.balance)} step="any" inputMode="decimal" required defaultValue={Number(e.balance)} />
                        <span className="small mut">{t(`Balance ${fmtEGP(e.balance, lang)}. You can pay part now and the rest later; the rest stays in the balance.`, `الرصيد ${fmtEGP(e.balance, lang)}. يمكنك صرف جزء الآن والباقي لاحقًا، ويبقى الباقي في الرصيد.`)}</span></label>
                      <label className="f" style={{ margin: 0 }}>{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={300} placeholder={t('Cash, Vodafone Cash…', 'نقدًا، فودافون كاش…')} /></label>
                    </ActForm> : <p className="small mut" style={{ margin: 0 }}>{Number(e.balance ?? 0) < 0 ? t('The balance is below zero because of an advance. It evens out with the next pay.', 'الرصيد بالسالب بسبب سلفة، ويتسوّى مع القبض التالي.') : t('Nothing is due to pay out now.', 'لا يوجد رصيد مستحق للصرف الآن.')}</p>}
                  </div>
                )}
              </div>

              {admin && (
                <div className="panel paymoney" style={{ marginTop: 16 }}>
                  <b>{t('Pay, bonus, deduction or advance', 'قبض أو مكافأة أو خصم أو سلفة')}</b>
                  <ActForm key={`adj-${who.id}-${(lines?.data || []).length}`} action={addAdjustment} submit={t('Save', 'حفظ')} btn="btn sm dark">
                    <input type="hidden" name="staff_id" value={who.id} />
                    <div className="row2">
                      <label className="f">{t('Type', 'النوع')}<select name="kind" defaultValue={chat ? 'bonus' : 'wage'}>
                        <option value="wage">{t('Pay (+), e.g. this week', 'قبض (+) مثل قبض هذا الأسبوع')}</option>
                        <option value="bonus">{t('Bonus (+)', 'مكافأة (+)')}</option>
                        <option value="deduction">{t('Deduction (−)', 'خصم (−)')}</option>
                        <option value="advance">{t('Advance (−), taken from their pay', 'سلفة (−) تُخصم من القبض')}</option>
                      </select></label>
                      <label className="f">{t('Amount (EGP)', 'المبلغ (جنيه)')}<input name="amount" type="number" min="1" max="100000" step="any" inputMode="decimal" required /></label>
                    </div>
                    <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('The team member sees it. Required for a deduction.', 'يراها عضو الفريق، ومطلوبة في الخصم.')}</small><input name="note" maxLength={300} placeholder={t('e.g. Pay for the week of 14 Dec', 'مثال: قبض أسبوع 14 ديسمبر')} /></label>
                    <p className="small mut" style={{ margin: 0 }}>{t('Pay and bonuses add to the balance. Deductions and advances come off it, and an advance can take the balance below zero until the next pay. Entries added here can be deleted from All entries below.', 'القبض والمكافأة يُضافان إلى الرصيد. الخصم والسلفة يُخصمان منه، والسلفة قد تجعل الرصيد بالسالب حتى القبض التالي. يمكن حذف ما يُضاف هنا من «كل القيود» بالأسفل.')}</p>
                  </ActForm>
                </div>
              )}
              <div className="panel" style={{ marginTop: 16 }}>
                <form className="row2" style={{ alignItems: 'end' }}>
                  {boss && <input type="hidden" name="who" value={who.id} />}
                  <label className="f" style={{ margin: 0 }}>{t('From', 'من')}<input type="date" name="from" defaultValue={from} /></label>
                  <label className="f" style={{ margin: 0 }}>{t('To', 'إلى')}<input type="date" name="to" defaultValue={to} /></label>
                  <button className="btn sm dark">{t('Calculate', 'احسب')}</button>
                </form>
                <table className="calc">
                  <tbody>
                    {chat && <>
                    <tr><td>{t('Sessions finished', 'الجلسات المنتهية')}</td><td>{e.sessions ?? 0}</td><td>+ {fmtEGP(e.sessions_total ?? 0, lang)}</td></tr>
                    <tr><td>{t('Late replies', 'الردود المتأخرة')}</td><td>{e.late ?? 0}</td><td>− {fmtEGP(e.late_total ?? 0, lang)}</td></tr>
                    <tr><td>{t('Closed without a reply', 'أُنهيت بلا رد')}</td><td>{e.noreply ?? 0}</td><td>− {fmtEGP(e.noreply_total ?? 0, lang)}</td></tr>
                    </>}
                    <tr><td>{t('Pay, bonuses and tasks', 'القبض والمكافآت والمهام')}</td><td></td><td>+ {fmtEGP(e.bonuses ?? 0, lang)}</td></tr>
                    <tr><td>{t('Other deductions', 'خصومات أخرى')}</td><td></td><td>− {fmtEGP(e.deductions ?? 0, lang)}</td></tr>
                    <tr className="tot"><td>{t('Earned in this period', 'المكتسب في هذه الفترة')}</td><td></td><td>{fmtEGP(e.net ?? 0, lang)}</td></tr>
                  </tbody>
                </table>
                {chat && <p className="small mut" style={{ marginBottom: 0 }}>
                  {t('Time active on the site:', 'مدة النشاط على الموقع:')}{' '}<b>{mins(e.minutes, lang === 'ar')}</b>{' '}{t('· Questions answered:', '· الأسئلة التي تم الرد عليها:')}{' '}<b>{e.answered ?? 0}</b>{' '}{t('· Average reply time:', '· متوسط وقت الرد:')}{' '}<b>{secs(e.avg_response_sec, lang === 'ar')}</b>{' '}{t('· Late replies:', '· الردود المتأخرة:')}{' '}<b>{e.late_replies ?? 0}</b>
                </p>}
                <p className="small" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 0 }}>
                  <Link href={q({ from: today, to: today })}>{t('Today', 'اليوم')}</Link>
                  <Link href={q({ from: new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }), to: today })}>{t('Last 7 days', 'آخر 7 أيام')}</Link>
                  <Link href={q({ from: today.slice(0, 8) + '01', to: today })}>{t('This month', 'هذا الشهر')}</Link>
                </p>
              </div>


              <div className="panel" style={{ marginTop: 16 }}>
                <b>{t('Payouts', 'المدفوعات')}</b>
                {!payouts.length ? <p className="mut small">{t('No payouts yet.', 'لا توجد مدفوعات بعد.')}</p> : (
                  <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
                    {payouts.map((p) => <li key={p.id}><b>{fmtEGP(p.amount, lang)}</b> · {cairoDate(p.created_at, lang)}{p.note ? ` · ${p.note}` : ''}</li>)}
                  </ul>
                )}
              </div>

              <div className="panel" style={{ marginTop: 16 }}>
                <b>{t('All entries', 'كل القيود')}</b>
                {!lines?.data?.length ? <p className="mut small">{t('Nothing yet.', 'لا يوجد شيء بعد.')}</p> : (
                  <div className="tablewrap"><table className="acct">
                    <thead><tr><th>{t('When', 'التاريخ')}</th><th>{t('What', 'البيان')}</th><th>{t('Amount', 'المبلغ')}</th><th>{t('Details', 'التفاصيل')}</th>{admin && <th></th>}</tr></thead>
                    <tbody>
                      {lines.data.map((l) => (
                        <tr key={l.id}>
                          <td className="small">{cairo(l.created_at, lang)}</td>
                          <td><span className={`tag ${PLUS[l.kind] ? 'ok' : l.kind === 'payout' ? '' : l.kind === 'advance' ? 'or' : 'bad'}`}>{(lang === 'ar' ? LABEL_AR : LABEL)[l.kind]}</span></td>
                          <td dir="ltr">{PLUS[l.kind] ? '+' : '−'} {fmtEGP(l.amount, lang)}</td>
                          <td className="small">{l.chat_id && boss ? <Link href={`/staff/chats/${l.chat_id}`}>{l.note || t('Open chat', 'فتح المحادثة')}</Link> : l.task_id && /^Task · /.test(l.note || '') ? `${t('Task', 'مهمة')} · ${l.note.slice(7)}` : l.note || ''}</td>
                          {admin && <td>{HAND.includes(l.kind) && !l.task_id && (
                            <form action={deleteAdjustment}><input type="hidden" name="id" value={l.id} /><ConfirmButton msg={t('Delete this entry?', 'حذف هذا القيد؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
                          )}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div></div>
  );
}
