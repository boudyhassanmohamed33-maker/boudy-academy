import Link from 'next/link';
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
export const metadata = { title: 'Assistant pay' };

const LABEL = { session: 'Session', late: 'Late reply', noreply: 'No reply', bonus: 'Bonus', deduction: 'Deduction', payout: 'Paid out' };
const LABEL_AR = { session: 'جلسة', late: 'رد متأخر', noreply: 'بلا رد', bonus: 'مكافأة', deduction: 'خصم', payout: 'تم الصرف' };
const PLUS = { session: true, bonus: true };
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const mins = (m) => { m = Number(m) || 0; return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const secs = (s) => (s == null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);

// Team pay: the science assistants' chat sessions (one price per finished session, set by the admin), plus
// every team member's task amounts and bonuses. "Pay out" records what was handed over and zeroes the balance.
// The admin and the admin team (read only) see everyone; an assistant sees only their own page.
export default async function Pay({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  const sp = await searchParams;
  const admin = profile.role === 'admin';
  const boss = admin || profile.role === 'manager';
  // the science assistant sees only the students' messages (round 12), so not this page either
  if (!boss) notFound();

  const { data: assistants } = boss
    ? await sb.from('profiles').select('id, full_name, email, avatar_path, blocked, role, staff_track').in('role', ['assistant', 'manager', 'teacher']).is('removed_at', null).eq('is_test', false).order('full_name')
    : { data: null };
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
  const q = (o) => `/staff/pay?${new URLSearchParams({ ...(who && boss ? { who: who.id } : {}), from, to, ...o })}`;

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{boss ? t('Team pay', 'مستحقات الفريق') : t('My earnings', 'أرباحي')}</h2>
      {boss && <p className="small mut" style={{ marginTop: 0 }}>{t('Task amounts are added when a task is done (see Tasks). Pay out records the money handed over, shows it as paid to both of you and brings the balance back to zero.', 'مبالغ المهام تُضاف عند إنجاز المهمة (راجع المهام). «صرف المستحقات» يسجّل المبلغ المسلَّم، ويظهر لكما كمبلغ تم صرفه، ويعيد الرصيد إلى صفر.')}</p>}

      <div className="panel payrule">
        <b>{t('How pay works', 'كيف يُحسب الأجر')}</b>
        <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
          <li>{t('Each chat session you answer and then close earns', 'كل جلسة محادثة ترد عليها ثم تنهيها تكسب')}{' '}<b>{fmtEGP(boss ? (rules?.session_price ?? 0) : (e.price ?? rules?.session_price ?? 0), lang)}</b>{boss ? ' (general price; each assistant can have their own)' : ''}. A session is usually one or two questions.</li>
          <li>{t('Reply within', 'الرد خلال')}{' '}<b>{rules?.late_minutes ?? 2} minutes</b> of the student&apos;s message.{Number(rules?.late_deduction) > 0 && <>{' '}{t('A later reply takes off', 'الرد المتأخر يخصم')}{' '}<b>{fmtEGP(rules.late_deduction, lang)}</b>.</>}</li>
          {Number(rules?.noreply_deduction) > 0 && <li>{t('Closing a session while a question has no reply takes off', 'إنهاء جلسة بها سؤال بلا رد يخصم')}{' '}<b>{fmtEGP(rules.noreply_deduction, lang)}</b>.</li>}
          <li>{t('A new price counts only for sessions after the change. Earlier sessions keep their price.', 'السعر الجديد يُحسب فقط للجلسات بعد التغيير، والجلسات السابقة تحتفظ بسعرها.')}</li>
        </ul>
        <Ar>كل جلسة تُغلقها بعد الرد عليها تُحسب لك بالسعر المحدد. الرد المتأخر أو إغلاق الجلسة بدون رد قد يُخصم.</Ar>
      </div>

      <div className="two" style={{ marginTop: 16 }}>
        <div>
          {boss && (
            <div className="panel">
              <b>{t('Team members', 'أعضاء الفريق')}</b>
              {!assistants?.length ? <p className="mut">{t('No team members yet. Add them on the Team page.', 'لا يوجد أعضاء فريق بعد. أضفهم من صفحة الفريق.')}</p> : (
                <div className="chatlist" style={{ marginTop: 8 }}>
                  {assistants.map((a) => (
                    <Link key={a.id} className={`chatrow ${who?.id === a.id ? 'on' : ''}`} href={`/staff/pay?who=${a.id}&from=${from}&to=${to}`}>
                      <Avatar id={a.id} path={a.avatar_path} name={a.full_name} size={36} />
                      <span className="body"><b>{a.full_name || a.email}</b><span className="small mut" style={{ display: 'block' }}>{roleLabel(a, lang)}</span>{a.blocked && <span className="tag bad" style={{ marginInlineStart: 6 }}>{t('Suspended', 'موقوف')}</span>}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
          {admin && (
            <div className="panel" style={{ marginTop: 16 }}>
              <b>{t('General rules', 'القواعد العامة')}</b>
              <ActForm action={savePayRules}>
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
                  <div><small>{t('Balance now', 'الرصيد الحالي')}</small><b>{fmtEGP(e.balance ?? 0, lang)}</b></div>
                  <div><small>{t('Earned in total', 'إجمالي المكتسب')}</small><b>{fmtEGP(e.total_earned ?? 0, lang)}</b></div>
                  <div><small>{t('Paid in total', 'إجمالي المدفوع')}</small><b>{fmtEGP(e.total_paid ?? 0, lang)}</b></div>
                  <div><small>{t('Payouts', 'المدفوعات')}</small><b>{e.payouts ?? 0}</b></div>
                </div>
                <p className="small mut" style={{ margin: 0 }}>{t('Price per session now:', 'سعر الجلسة الآن:')}{' '}<b>{fmtEGP(e.price ?? 0, lang)}</b>{boss && own?.data?.session_price == null ? ' (general price)' : ''}</p>
                {admin && (
                  <div className="row2" style={{ marginTop: 10, alignItems: 'end' }}>
                    <form action={saveStaffPrice} className="inline-f">
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>{t('This assistant’s price (EGP)', 'سعر هذا المساعد (جنيه)')}<input name="session_price" inputMode="decimal" defaultValue={own?.data?.session_price ?? ''} placeholder={`${t('General:', 'العام:')} ${rules?.session_price ?? 10}`} /></label>
                      <button className="btn sm">{t('Save price', 'حفظ السعر')}</button>
                    </form>
                    <ActForm action={payOut} submit={`${t('Pay out', 'صرف')} ${fmtEGP(e.balance ?? 0, lang)}`} btn="btn sm dark"
                      confirm={t(`Record that you paid ${who.full_name} ${fmtEGP(e.balance ?? 0, lang)}? The balance goes back to 0.`, `تسجيل أنك دفعت إلى ${who.full_name} مبلغ ${fmtEGP(e.balance ?? 0, lang)}؟ سيعود الرصيد إلى 0.`)}>
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={300} placeholder={t('Cash, Vodafone Cash…', 'نقدًا، فودافون كاش…')} /></label>
                    </ActForm>
                  </div>
                )}
              </div>

              <div className="panel" style={{ marginTop: 16 }}>
                <form className="row2" style={{ alignItems: 'end' }}>
                  {boss && <input type="hidden" name="who" value={who.id} />}
                  <label className="f" style={{ margin: 0 }}>{t('From', 'من')}<input type="date" name="from" defaultValue={from} /></label>
                  <label className="f" style={{ margin: 0 }}>{t('To', 'إلى')}<input type="date" name="to" defaultValue={to} /></label>
                  <button className="btn sm dark">{t('Calculate', 'احسب')}</button>
                </form>
                <table className="calc">
                  <tbody>
                    <tr><td>{t('Sessions finished', 'الجلسات المنتهية')}</td><td>{e.sessions ?? 0}</td><td>+ {fmtEGP(e.sessions_total ?? 0, lang)}</td></tr>
                    <tr><td>{t('Late replies', 'الردود المتأخرة')}</td><td>{e.late ?? 0}</td><td>− {fmtEGP(e.late_total ?? 0, lang)}</td></tr>
                    <tr><td>{t('Closed without a reply', 'أُنهيت بلا رد')}</td><td>{e.noreply ?? 0}</td><td>− {fmtEGP(e.noreply_total ?? 0, lang)}</td></tr>
                    <tr><td>{t('Bonuses and tasks', 'المكافآت والمهام')}</td><td></td><td>+ {fmtEGP(e.bonuses ?? 0, lang)}</td></tr>
                    <tr><td>{t('Other deductions', 'خصومات أخرى')}</td><td></td><td>− {fmtEGP(e.deductions ?? 0, lang)}</td></tr>
                    <tr className="tot"><td>{t('Earned in this period', 'المكتسب في هذه الفترة')}</td><td></td><td>{fmtEGP(e.net ?? 0, lang)}</td></tr>
                  </tbody>
                </table>
                <p className="small mut" style={{ marginBottom: 0 }}>
                  Time active on the site: <b>{mins(e.minutes)}</b>{' '}{t('· Questions answered:', '· الأسئلة التي تم الرد عليها:')}{' '}<b>{e.answered ?? 0}</b>{' '}{t('· Average reply time:', '· متوسط وقت الرد:')}{' '}<b>{secs(e.avg_response_sec)}</b>{' '}{t('· Late replies:', '· الردود المتأخرة:')}{' '}<b>{e.late_replies ?? 0}</b>
                </p>
                <p className="small" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 0 }}>
                  <Link href={q({ from: today, to: today })}>{t('Today', 'اليوم')}</Link>
                  <Link href={q({ from: new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }), to: today })}>{t('Last 7 days', 'آخر 7 أيام')}</Link>
                  <Link href={q({ from: today.slice(0, 8) + '01', to: today })}>{t('This month', 'هذا الشهر')}</Link>
                </p>
              </div>

              {admin && (
                <div className="panel" style={{ marginTop: 16 }}>
                  <b>{t('Add a bonus or a deduction', 'إضافة مكافأة أو خصم')}</b>
                  <ActForm action={addAdjustment} submit={t('Add', 'إضافة')}>
                    <input type="hidden" name="staff_id" value={who.id} />
                    <div className="row2">
                      <label className="f">{t('Type', 'النوع')}<select name="kind" defaultValue="bonus"><option value="bonus">{t('Bonus (+)', 'مكافأة (+)')}</option><option value="deduction">{t('Deduction (−)', 'خصم (−)')}</option></select></label>
                      <label className="f">{t('Amount (EGP)', 'المبلغ (جنيه)')}<input name="amount" inputMode="decimal" required /></label>
                    </div>
                    <label className="f">{t('Reason', 'السبب')}{' '}<small>{t('The team member sees it', 'يراه عضو الفريق')}</small><input name="note" maxLength={300} /><Ar>السبب يظهر لعضو الفريق</Ar></label>
                  </ActForm>
                </div>
              )}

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
                          <td><span className={`tag ${PLUS[l.kind] ? 'ok' : l.kind === 'payout' ? '' : 'bad'}`}>{(lang === 'ar' ? LABEL_AR : LABEL)[l.kind]}</span></td>
                          <td dir="ltr">{PLUS[l.kind] ? '+' : '−'} {fmtEGP(l.amount, lang)}</td>
                          <td className="small">{l.chat_id && boss ? <Link href={`/staff/chats/${l.chat_id}`}>{l.note || t('Open chat', 'فتح المحادثة')}</Link> : l.task_id && /^Task · /.test(l.note || '') ? `${t('Task', 'مهمة')} · ${l.note.slice(7)}` : l.note || ''}</td>
                          {admin && <td>{['bonus', 'deduction'].includes(l.kind) && !l.task_id && (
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
