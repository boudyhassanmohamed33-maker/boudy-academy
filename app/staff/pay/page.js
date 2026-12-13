import Link from 'next/link';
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
const PLUS = { session: true, bonus: true };
const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : null);
const cairoToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const mins = (m) => { m = Number(m) || 0; return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const secs = (s) => (s == null ? '—' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);

// Pay for the science assistants: one price per finished chat session, set by the admin.
// The admin and the admin team (read only) see everyone; an assistant sees only their own page.
export default async function Pay({ searchParams }) {
  const { sb, user, profile } = await requireStaff();
  const sp = await searchParams;
  const admin = profile.role === 'admin';
  const boss = admin || profile.role === 'manager';
  if (!boss && profile.role !== 'assistant') notFound();

  const { data: assistants } = boss
    ? await sb.from('profiles').select('id, full_name, email, avatar_path, blocked').eq('role', 'assistant').is('removed_at', null).eq('is_test', false).order('full_name')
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
    who ? sb.from('pay_ledger').select('id, kind, amount, note, chat_id, created_at').eq('staff_id', who.id).order('created_at', { ascending: false }).limit(150) : { data: [] },
    who ? sb.from('staff_permissions').select('session_price').eq('staff_id', who.id).maybeSingle() : { data: null },
  ]);
  const e = earn?.data?.[0] || {};
  const payouts = (lines?.data || []).filter((l) => l.kind === 'payout');
  const q = (o) => `/staff/pay?${new URLSearchParams({ ...(who && boss ? { who: who.id } : {}), from, to, ...o })}`;

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{boss ? 'Assistant pay' : 'My earnings'}</h2>

      <div className="panel payrule">
        <b>How pay works</b>
        <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
          <li>Each chat session you answer and then close earns <b>{fmtEGP(boss ? (rules?.session_price ?? 0) : (e.price ?? rules?.session_price ?? 0))}</b>{boss ? ' (general price; each assistant can have their own)' : ''}. A session is usually one or two questions.</li>
          <li>Reply within <b>{rules?.late_minutes ?? 2} minutes</b> of the student&apos;s message.{Number(rules?.late_deduction) > 0 && <> A later reply takes off <b>{fmtEGP(rules.late_deduction)}</b>.</>}</li>
          {Number(rules?.noreply_deduction) > 0 && <li>Closing a session while a question has no reply takes off <b>{fmtEGP(rules.noreply_deduction)}</b>.</li>}
          <li>A new price counts only for sessions after the change. Earlier sessions keep their price.</li>
        </ul>
        <Ar>كل جلسة تُغلقها بعد الرد عليها تُحسب لك بالسعر المحدد. الرد المتأخر أو إغلاق الجلسة بدون رد قد يُخصم.</Ar>
      </div>

      <div className="two" style={{ marginTop: 16 }}>
        <div>
          {boss && (
            <div className="panel">
              <b>Assistants</b>
              {!assistants?.length ? <p className="mut">No assistants yet. Add one on the Team page.</p> : (
                <div className="chatlist" style={{ marginTop: 8 }}>
                  {assistants.map((a) => (
                    <Link key={a.id} className={`chatrow ${who?.id === a.id ? 'on' : ''}`} href={`/staff/pay?who=${a.id}&from=${from}&to=${to}`}>
                      <Avatar id={a.id} path={a.avatar_path} name={a.full_name} size={36} />
                      <span className="body"><b>{a.full_name || a.email}</b>{a.blocked && <span className="tag bad" style={{ marginInlineStart: 6 }}>Suspended</span>}</span>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
          {admin && (
            <div className="panel" style={{ marginTop: 16 }}>
              <b>General rules</b>
              <ActForm action={savePayRules}>
                <div className="row2">
                  <label className="f">Price per session (EGP)<input name="session_price" inputMode="decimal" defaultValue={rules?.session_price ?? 10} /><Ar>سعر الجلسة الافتراضي</Ar></label>
                  <label className="f">Late after (minutes)<input name="late_minutes" inputMode="numeric" defaultValue={rules?.late_minutes ?? 2} /><Ar>يُعتبر الرد متأخرًا بعد</Ar></label>
                </div>
                <div className="row2">
                  <label className="f">Deduction for a late reply (EGP)<input name="late_deduction" inputMode="decimal" defaultValue={rules?.late_deduction ?? 0} /><Ar>0 = بدون خصم</Ar></label>
                  <label className="f">Deduction for no reply (EGP)<input name="noreply_deduction" inputMode="decimal" defaultValue={rules?.noreply_deduction ?? 0} /><Ar>عند إغلاق الجلسة بدون رد</Ar></label>
                </div>
              </ActForm>
            </div>
          )}
        </div>

        <div>
          {!who ? <p className="panel mut">No assistant selected.</p> : (
            <>
              <div className="panel">
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                  <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={who.id} path={who.avatar_path} name={who.full_name} size={48} /><b>{who.full_name}</b></span>
                  {boss && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/review?who=${who.id}`}>Review chats</Link>}
                </div>
                <div className="paynums">
                  <div><small>Balance now</small><b>{fmtEGP(e.balance ?? 0)}</b></div>
                  <div><small>Earned in total</small><b>{fmtEGP(e.total_earned ?? 0)}</b></div>
                  <div><small>Paid in total</small><b>{fmtEGP(e.total_paid ?? 0)}</b></div>
                  <div><small>Payouts</small><b>{e.payouts ?? 0}</b></div>
                </div>
                <p className="small mut" style={{ margin: 0 }}>Price per session now: <b>{fmtEGP(e.price ?? 0)}</b>{boss && own?.data?.session_price == null ? ' (general price)' : ''}</p>
                {admin && (
                  <div className="row2" style={{ marginTop: 10, alignItems: 'end' }}>
                    <form action={saveStaffPrice} className="inline-f">
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>This assistant&apos;s price (EGP)<input name="session_price" inputMode="decimal" defaultValue={own?.data?.session_price ?? ''} placeholder={`General: ${rules?.session_price ?? 10}`} /></label>
                      <button className="btn sm">Save price</button>
                    </form>
                    <ActForm action={payOut} submit={`Pay out ${fmtEGP(e.balance ?? 0)}`} btn="btn sm dark"
                      confirm={`Record that you paid ${who.full_name} ${fmtEGP(e.balance ?? 0)}? The balance goes back to 0.`}>
                      <input type="hidden" name="staff_id" value={who.id} />
                      <label className="f" style={{ margin: 0 }}>Note <small>Optional</small><input name="note" maxLength={300} placeholder="Cash, Vodafone Cash…" /></label>
                    </ActForm>
                  </div>
                )}
              </div>

              <div className="panel" style={{ marginTop: 16 }}>
                <form className="row2" style={{ alignItems: 'end' }}>
                  {boss && <input type="hidden" name="who" value={who.id} />}
                  <label className="f" style={{ margin: 0 }}>From<input type="date" name="from" defaultValue={from} /></label>
                  <label className="f" style={{ margin: 0 }}>To<input type="date" name="to" defaultValue={to} /></label>
                  <button className="btn sm dark">Calculate</button>
                </form>
                <table className="calc">
                  <tbody>
                    <tr><td>Sessions finished</td><td>{e.sessions ?? 0}</td><td>+ {fmtEGP(e.sessions_total ?? 0)}</td></tr>
                    <tr><td>Late replies</td><td>{e.late ?? 0}</td><td>− {fmtEGP(e.late_total ?? 0)}</td></tr>
                    <tr><td>Closed without a reply</td><td>{e.noreply ?? 0}</td><td>− {fmtEGP(e.noreply_total ?? 0)}</td></tr>
                    <tr><td>Bonuses</td><td></td><td>+ {fmtEGP(e.bonuses ?? 0)}</td></tr>
                    <tr><td>Other deductions</td><td></td><td>− {fmtEGP(e.deductions ?? 0)}</td></tr>
                    <tr className="tot"><td>Earned in this period</td><td></td><td>{fmtEGP(e.net ?? 0)}</td></tr>
                  </tbody>
                </table>
                <p className="small mut" style={{ marginBottom: 0 }}>
                  Time active on the site: <b>{mins(e.minutes)}</b> · Questions answered: <b>{e.answered ?? 0}</b> · Average reply time: <b>{secs(e.avg_response_sec)}</b> · Late replies: <b>{e.late_replies ?? 0}</b>
                </p>
                <p className="small" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 0 }}>
                  <Link href={q({ from: today, to: today })}>Today</Link>
                  <Link href={q({ from: new Date(Date.now() - 6 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }), to: today })}>Last 7 days</Link>
                  <Link href={q({ from: today.slice(0, 8) + '01', to: today })}>This month</Link>
                </p>
              </div>

              {admin && (
                <div className="panel" style={{ marginTop: 16 }}>
                  <b>Add a bonus or a deduction</b>
                  <ActForm action={addAdjustment} submit="Add">
                    <input type="hidden" name="staff_id" value={who.id} />
                    <div className="row2">
                      <label className="f">Type<select name="kind" defaultValue="bonus"><option value="bonus">Bonus (+)</option><option value="deduction">Deduction (−)</option></select></label>
                      <label className="f">Amount (EGP)<input name="amount" inputMode="decimal" required /></label>
                    </div>
                    <label className="f">Reason <small>The assistant sees it</small><input name="note" maxLength={300} /><Ar>السبب يظهر للمساعد</Ar></label>
                  </ActForm>
                </div>
              )}

              <div className="panel" style={{ marginTop: 16 }}>
                <b>Payouts</b>
                {!payouts.length ? <p className="mut small">No payouts yet.</p> : (
                  <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>
                    {payouts.map((p) => <li key={p.id}><b>{fmtEGP(p.amount)}</b> · {cairoDate(p.created_at)}{p.note ? ` · ${p.note}` : ''}</li>)}
                  </ul>
                )}
              </div>

              <div className="panel" style={{ marginTop: 16 }}>
                <b>All entries</b>
                {!lines?.data?.length ? <p className="mut small">Nothing yet.</p> : (
                  <div className="tablewrap"><table className="acct">
                    <thead><tr><th>When</th><th>What</th><th>Amount</th><th>Details</th>{admin && <th></th>}</tr></thead>
                    <tbody>
                      {lines.data.map((l) => (
                        <tr key={l.id}>
                          <td className="small">{cairo(l.created_at)}</td>
                          <td><span className={`tag ${PLUS[l.kind] ? 'ok' : l.kind === 'payout' ? '' : 'bad'}`}>{LABEL[l.kind]}</span></td>
                          <td dir="ltr">{PLUS[l.kind] ? '+' : '−'} {fmtEGP(l.amount)}</td>
                          <td className="small">{l.chat_id && boss ? <Link href={`/staff/chats/${l.chat_id}`}>{l.note || 'Open chat'}</Link> : l.note || ''}</td>
                          {admin && <td>{['bonus', 'deduction'].includes(l.kind) && (
                            <form action={deleteAdjustment}><input type="hidden" name="id" value={l.id} /><ConfirmButton msg="Delete this entry?">Delete</ConfirmButton></form>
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
