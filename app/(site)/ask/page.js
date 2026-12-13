import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import AskForm from './AskForm';
import { cairo as ago } from '@/lib/util';
import { getT } from '@/lib/lang';
import PushSetup from '@/components/PushSetup';
import AutoRefresh from '@/components/AutoRefresh';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Messages' };

// The student's messages, like WhatsApp: "BoUdy Academy" (messages from the academy) pinned on top,
// then each named chat with the team. Asking is possible only in courses opened for the student (checked in the database).
export default async function Ask({ searchParams }) {
  const { sb, user, profile } = await requireStudent();
  const sp = await searchParams;
  const { lang, t } = await getT();
  if (profile.role !== 'student') {
    return <div className="band"><div className="wrap"><p className="panel">Chats are for students. Team replies are in the <Link href="/staff/chats">team area</Link>.</p></div></div>;
  }
  const now = new Date().toISOString();
  const [{ data: ovs }, { data: subsc }, { data: chats }, { data: inbox }] = await Promise.all([
    sb.from('access_overrides').select('subject_id, state').eq('student_id', user.id).is('lesson_id', null),
    sb.from('subscriptions').select('subject_id').eq('student_id', user.id).lte('starts_at', now).gte('ends_at', now),
    sb.from('chats').select('id, title, status, waiting_since, last_message_at, last_staff_at, student_seen_at, subjects(name)').eq('student_id', user.id).order('last_message_at', { ascending: false }).limit(100),
    sb.from('academy_inbox').select('read_at, academy_messages(body, created_at)').eq('student_id', user.id).limit(500),
  ]);
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => o.subject_id));
  const ids = [...new Set([...(ovs || []).filter((o) => o.state === 'open' || o.state === 'all').map((o) => o.subject_id), ...(subsc || []).map((s) => s.subject_id)])].filter((id) => !locked.has(id));
  const { data: subjects } = ids.length ? await sb.from('subjects').select('id, name').in('id', ids).order('name') : { data: [] };
  const open = (chats || []).filter((c) => c.status === 'open');
  const ended = (chats || []).filter((c) => c.status !== 'open');
  const academy = (inbox || []).filter((r) => r.academy_messages).sort((a, b) => String(b.academy_messages.created_at).localeCompare(String(a.academy_messages.created_at)));
  const unreadAcademy = academy.filter((r) => !r.read_at).length;
  const lastAcademy = academy[0]?.academy_messages;
  const unread = (c) => c.last_staff_at && (!c.student_seen_at || c.last_staff_at > c.student_seen_at);
  const Row = ({ c }) => (
    <Link className={`chatrow big ${c.status === 'open' ? '' : 'ended'} ${unread(c) ? 'unread' : ''}`} href={`/ask/${c.id}`}>
      <span className="cav" aria-hidden="true">{(c.subjects?.name || '?').trim().slice(0, 2)}</span>
      <span className="body"><b>{c.title}</b><span className="small mut">{c.subjects?.name} · {ago(c.last_message_at, lang)}</span></span>
      {unread(c) ? <span className="tag new">{t('New reply', 'رد جديد')}</span>
        : c.status !== 'open' ? <span className="tag">{t('Closed', 'مغلقة')}</span>
        : c.waiting_since ? <span className="tag or">{t('Awaiting reply', 'بانتظار الرد')}</span>
        : <span className="tag ok">{t('Answered', 'تم الرد')}</span>}
    </Link>
  );
  return (
    <div className="band">
      <div className="wrap">
        <div className="msghero">
          <span className="mhic" aria-hidden="true"><svg viewBox="0 0 24 24" width="34" height="34"><path fill="currentColor" d="M12 3C6.5 3 2 6.9 2 11.7c0 2.5 1.2 4.8 3.2 6.4L4.5 22l4.2-2.2c1 .3 2.1.4 3.3.4 5.5 0 10-3.9 10-8.6S17.5 3 12 3Z" /></svg></span>
          <div>
            <h1>{t('Messages', 'الرسائل')}</h1>
            <p>{t('Ask the team about any lecture and get the answer here. Messages from BoUdy Academy arrive here too.', 'اسأل الفريق عن أي محاضرة وهتلاقي الرد هنا. ورسائل BoUdy Academy بتوصل هنا كمان.')}</p>
          </div>
        </div>
        <PushSetup compact />
        <div className="two">
          <div>
            <Link className={`chatrow big academy ${unreadAcademy ? 'unread' : ''}`} href="/ask/academy">
              <img className="cav logo" src="/icons/icon-192.png" alt="" width="48" height="48" />
              <span className="body"><b>BoUdy Academy</b>
                <span className="small mut" dir="auto">{lastAcademy?.body ? String(lastAcademy.body).slice(0, 70) : t('Announcements from the academy', 'إعلانات الأكاديمية')}</span>
              </span>
              {unreadAcademy > 0 && <b className="ubadge">{unreadAcademy}</b>}
            </Link>
            <h3 style={{ marginTop: 18 }}>{t('My chats', 'محادثاتي')}</h3>
            {!chats?.length && <p className="mut">{t('No chats yet. Start one with your question.', 'لا توجد محادثات بعد. ابدأ محادثة بسؤالك.')}</p>}
            <div className="chatlist">{open.map((c) => <Row key={c.id} c={c} />)}</div>
            {ended.length > 0 && <>
              <h3 style={{ marginTop: 20 }}>{t('Closed chats', 'المحادثات المغلقة')}</h3>
              <div className="chatlist">{ended.map((c) => <Row key={c.id} c={c} />)}</div>
            </>}
          </div>
          <div>
            {subjects?.length ? <AskForm lang={lang} subjects={subjects} preset={ids.includes(sp?.s) ? sp.s : ''} />
              : <p className="panel">{t('You can ask questions once a course is opened for you.', 'يمكنك طرح الأسئلة بعد فتح كورس لك.')}</p>}
          </div>
        </div>
      </div>
      <AutoRefresh seconds={30} />
    </div>
  );
}
