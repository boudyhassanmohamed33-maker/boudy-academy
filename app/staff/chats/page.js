import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { since, cairo } from '@/lib/util';
import AutoRefresh from '@/components/AutoRefresh';
import Avatar from '@/components/Avatar';
import { getT } from '@/lib/lang';
import { maskStudent } from '@/lib/mask';

export const dynamic = 'force-dynamic';

const TABS = [['waiting', 'Awaiting reply', 'بانتظار الرد'], ['open', 'Open', 'مفتوحة'], ['ended', 'Closed', 'منتهية'], ['all', 'All', 'الكل']];

// Each team member sees only the chats they may answer (database rule):
// admin: all; teacher: own subjects; assistant: assigned subjects (or all when none is assigned)
export default async function StaffChats({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, profile } = await requireStaff();
  const sp = await searchParams;
  const tab = TABS.some(([v]) => v === sp?.tab) ? sp.tab : 'waiting';
  const admin = profile.role === 'admin' || profile.role === 'manager';
  const assistant = profile.role === 'assistant';
  let q = sb.from('chats').select('id, title, status, waiting_since, last_message_at, ended_at, subject_id, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path, student_code)').limit(100);
  if (tab === 'waiting') q = q.eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since', { ascending: true });
  else if (tab === 'open') q = q.eq('status', 'open').order('last_message_at', { ascending: false });
  else if (tab === 'ended') q = q.eq('status', 'ended').order('ended_at', { ascending: false });
  else q = q.order('last_message_at', { ascending: false });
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
  const [{ data: chats, error }, rules, earn] = await Promise.all([
    q,
    assistant ? sb.from('assistant_pay_rules').select('late_minutes, late_deduction, noreply_deduction').eq('id', true).maybeSingle() : { data: null },
    assistant ? sb.rpc('assistant_earnings', { p_staff: profile.id, p_from: new Date(0).toISOString(), p_to: new Date(Date.now() + 6e4).toISOString() }) : { data: null },
  ]);
  for (const c of chats || []) c.student = maskStudent(c.student, profile, lang);
  const r = rules?.data, e = earn?.data?.[0];
  const link = (t) => `/staff/chats?tab=${t}${sp?.by ? `&by=${sp.by}` : ''}`;
  return (
    <div className="band"><div className="wrap inbox">
      <h2>{t('Student chats', 'محادثات الطلاب')}</h2>
      {assistant && r && (
        <p className="panel payrule small" style={{ margin: '0 0 14px' }}>
          {t('Each session you answer and then close earns', 'كل جلسة ترد عليها ثم تنهيها تكسبك')} <b>EGP {Number(e?.price ?? 0).toLocaleString('en')}</b>{t('. Please reply within', '. يرجى الرد خلال')}{' '}<b>{r.late_minutes} {t('minutes', 'دقيقة')}</b>
          {Number(r.late_deduction) > 0 ? <> {t('(a later reply takes off', '(الرد المتأخر يخصم')} EGP {Number(r.late_deduction).toLocaleString('en')})</> : null}
          {Number(r.noreply_deduction) > 0 ? <>{t(", and don't close a session before answering (", '، ولا تنهِ جلسة قبل الرد (خصم ')}EGP {Number(r.noreply_deduction).toLocaleString('en')}{t(' off)', ')')}</> : null}.
          {' '}{t('Your balance:', 'رصيدك:')} <b>EGP {Number(e?.balance ?? 0).toLocaleString('en')}</b> · <Link href="/staff/pay">{t('My earnings', 'أرباحي')}</Link>
        </p>
      )}
      {byName && <p className="okmsg">{t('Chats answered by', 'محادثات رد عليها')} {byName} · <Link href={`/staff/chats?tab=${tab}`}>{t('Clear filter', 'إلغاء التصفية')}</Link></p>}
      <p className="seg" style={{ display: 'inline-flex', marginBottom: 14 }}>
        {TABS.map(([v, en, ar]) => <Link key={v} href={link(v)} className={tab === v ? "on" : ""} style={{ padding: "6px 12px", textDecoration: "none" }}>{lang === 'ar' ? ar : en}</Link>)}
      </p>
      {error && <p className="err">{error.message}</p>}
      {!chats?.length && <p className="mut">{tab === 'waiting' ? t('No one is waiting for a reply.', 'لا يوجد أحد بانتظار الرد.') : t('No chats here.', 'لا توجد محادثات هنا.')}</p>}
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
