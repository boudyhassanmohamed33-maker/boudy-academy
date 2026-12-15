import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { since, cairo, fmtEGP } from '@/lib/util';
import AutoRefresh from '@/components/AutoRefresh';
import Avatar from '@/components/Avatar';
import { getT } from '@/lib/lang';
import { maskStudent } from '@/lib/mask';
import { dayName, clock, onDuty, nextShift } from '@/lib/shifts';
import { myTeachingIds } from '@/lib/staff';

export const dynamic = 'force-dynamic';

const TABS = [['waiting', 'Awaiting reply', 'بانتظار الرد'], ['open', 'Open', 'مفتوحة'], ['ended', 'Closed', 'منتهية'], ['all', 'All', 'الكل']];
// the science assistant: only the chats waiting for a reply, and the ones he is answering now
const ATABS = [['waiting', 'Awaiting reply', 'بانتظار الرد'], ['open', 'I am answering', 'أرد عليها الآن']];

// Each team member sees only the chats they may answer (database rule):
// admin: all; teacher: own subjects; assistant: assigned subjects (or all when none is assigned)
export default async function StaffChats({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, profile } = await requireStaff();
  const sp = await searchParams;
  const admin = profile.role === 'admin' || profile.role === 'manager';
  const assistant = profile.role === 'assistant';
  const tabs = assistant ? ATABS : TABS;
  const tab = tabs.some(([v]) => v === sp?.tab) ? sp.tab : 'waiting';
  let q = sb.from('chats').select('id, title, status, waiting_since, last_message_at, ended_at, subject_id, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path, student_code)').limit(100);
  if (tab === 'waiting') q = q.eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since', { ascending: true });
  else if (tab === 'open' && assistant) q = q.eq('status', 'open').is('waiting_since', null).order('last_message_at', { ascending: false });
  else if (tab === 'open') q = q.eq('status', 'open').order('last_message_at', { ascending: false });
  else if (tab === 'ended') q = q.eq('status', 'ended').order('ended_at', { ascending: false });
  else q = q.order('last_message_at', { ascending: false });
  // the admin's "My teaching" view: only chats about the courses he explains himself
  const mineOnly = profile.role === 'admin' && sp?.mine === '1';
  if (mineOnly) { const ids = await myTeachingIds(sb, profile); q = q.in('subject_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']); }
  let byName = '';
  if (admin && sp?.by) {
    const [{ data: mine }, { data: who }] = await Promise.all([
      sb.from('chat_messages').select('chat_id').eq('sender_id', sp.by).eq('from_staff', true).limit(1000),
      sb.from('profiles').select('full_name').eq('id', sp.by).maybeSingle(),
    ]);
    byName = who?.full_name || '';
    const ids = [...new Set((mine || []).map((m) => m.chat_id))];
    q = q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  }
  const [{ data: chats, error }, rules, earn, hours] = await Promise.all([
    q,
    assistant ? sb.from('assistant_pay_rules').select('late_minutes, late_deduction, noreply_deduction').eq('id', true).maybeSingle() : { data: null },
    // right after he closes a session: what it added (no price is shown before the work is done)
    assistant && /^[0-9a-f-]{36}$/i.test(String(sp?.ended || '')) ? sb.from('pay_ledger').select('kind, amount').eq('staff_id', profile.id).eq('chat_id', sp.ended).limit(20) : { data: null },
    assistant ? sb.from('staff_shifts').select('dow, start_min, end_min').eq('staff_id', profile.id) : { data: null },
  ]);
  const off = assistant && !onDuty(hours?.data);
  const next = off ? nextShift(hours?.data) : null;
  for (const c of chats || []) c.student = maskStudent(c.student, profile, lang);
  const r = rules?.data;
  const got = (earn?.data || []).reduce((a, x) => a + (x.kind === 'session' || x.kind === 'bonus' ? 1 : -1) * Number(x.amount || 0), 0);
  const gotSession = (earn?.data || []).some((x) => x.kind === 'session');
  const link = (t) => `/staff/chats?tab=${t}${sp?.by ? `&by=${sp.by}` : ''}${mineOnly ? '&mine=1' : ''}`;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>{assistant ? t('Student messages', 'رسائل الطلاب') : mineOnly ? t('My students\' messages', 'رسائل طلابي') : t('Student chats', 'محادثات الطلاب')}</h2>
      {mineOnly && <p className="small mut" style={{ marginTop: -6 }}>{t('Only chats about the courses you teach.', 'المحادثات الخاصة بالكورسات التي تشرحها فقط.')}{' '}<Link href="/staff/chats">{t('See all chats', 'عرض كل المحادثات')}</Link></p>}
      {assistant && r && (
        <p className="panel payrule small" style={{ margin: '0 0 14px' }}>
          {t('Each session you answer and then close is added to your earnings, and you see its amount when you close it. Please reply within', 'كل جلسة ترد عليها ثم تنهيها تُضاف إلى أرباحك، وترى مبلغها عند إنهائها. يرجى الرد خلال')}{' '}<b>{r.late_minutes} {t('minutes', 'دقيقة')}</b>
          {Number(r.late_deduction) > 0 || Number(r.noreply_deduction) > 0 ? <>{t('; a late reply or closing a session without a reply is deducted', '، والرد المتأخر أو إنهاء جلسة بلا رد يُخصم')}</> : null}.
        </p>
      )}
      {assistant && sp?.ended && (
        <p className="okmsg" role="status" style={{ margin: '0 0 14px' }}>
          {gotSession
            ? <>{t('Session closed.', 'تم إنهاء الجلسة.')}{' '}<b dir="ltr">{got >= 0 ? '+' : '−'} {fmtEGP(Math.abs(got), lang)}</b>{' '}{t('added to your earnings.', 'أُضيفت إلى أرباحك.')} <Link href="/staff/tasks">{t('My earnings', 'أرباحي')}</Link></>
            : got < 0 ? <>{t('Session closed without a reply.', 'تم إنهاء الجلسة بلا رد.')}{' '}<b dir="ltr">− {fmtEGP(-got, lang)}</b></>
            : t('Session closed. It is not counted because it had no reply from you.', 'تم إنهاء الجلسة، ولا تُحسب لأنها بلا رد منك.')}
        </p>
      )}
      {off && (
        <p className="panel small" style={{ margin: '0 0 14px' }}>
          {t('You are outside your working hours, so no student messages show now.', 'أنت خارج مواعيد عملك، لذلك لا تظهر رسائل الطلاب الآن.')}
          {next ? <> {t('Your next hours:', 'مواعيدك القادمة:')} <b>{dayName(next.dow, t)}</b> <b dir="ltr">{clock(next.start_min)} – {clock(next.end_min)}</b>.</> : null}
        </p>
      )}
      {byName && <p className="okmsg">{t('Chats answered by', 'محادثات رد عليها')} {byName} · <Link href={`/staff/chats?tab=${tab}${mineOnly ? '&mine=1' : ''}`}>{t('Clear filter', 'إلغاء التصفية')}</Link></p>}
      <p className="seg" style={{ display: 'inline-flex', marginBottom: 14 }}>
        {tabs.map(([v, en, ar]) => <Link key={v} href={link(v)} className={tab === v ? "on" : ""} style={{ padding: "6px 12px", textDecoration: "none" }}>{lang === 'ar' ? ar : en}</Link>)}
      </p>
      {error && <p className="err">{error.message}</p>}
      {!chats?.length && !off && <p className="mut">{tab === 'waiting' ? t('No one is waiting for a reply.', 'لا يوجد أحد بانتظار الرد.') : t('No chats here.', 'لا توجد محادثات هنا.')}</p>}
      {assistant && <p className="small mut">{t('A chat leaves this list once you close it.', 'المحادثة تختفي من هنا بمجرد إنهائها.')}</p>}
      <div className="chatlist">
        {(chats || []).map((c) => (
          <Link key={c.id} className={`chatrow ${c.status === 'open' ? '' : 'ended'}`} href={`/staff/chats/${c.id}`}>
            <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={48} />
            <span className="body"><b>{c.student?.full_name || t('Student', 'طالب')}</b><span className="small mut" style={{ display: 'block' }}>{c.title} · {c.subjects?.name}</span></span>
            <span className="side">
              <small className="mut">{cairo(c.last_message_at, lang)}</small>
              {c.status !== 'open' ? <span className="tag">{t('Closed', 'مغلق')}</span>
                : c.waiting_since ? <span className="tag or">{t('Waiting', 'ينتظر')} {since(c.waiting_since, lang)}</span>
                : <span className="tag ok">{t('Answered', 'تم الرد')}</span>}
            </span>
          </Link>
        ))}
      </div>
      <AutoRefresh seconds={30} />
    </div></div>
  );
}
