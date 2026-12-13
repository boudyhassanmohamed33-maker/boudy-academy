import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import AskForm from './AskForm';
import { cairo as ago } from '@/lib/util';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Questions' };


// The student's chats, like WhatsApp: each chat has a name, and old chats stay here to go back to.
// Asking is possible only in subjects that are opened for the student (checked again in the database).
export default async function Ask({ searchParams }) {
  const { sb, user, profile } = await requireStudent();
  const sp = await searchParams;
  const { lang, t } = await getT();
  if (profile.role !== 'student') {
    return <div className="band"><div className="wrap"><p className="panel">Chats are for students. Team replies are in the <Link href="/staff/chats">team area</Link>.</p></div></div>;
  }
  const now = new Date().toISOString();
  const [{ data: ovs }, { data: subsc }, { data: chats }] = await Promise.all([
    sb.from('access_overrides').select('subject_id, state').eq('student_id', user.id).is('lesson_id', null),
    sb.from('subscriptions').select('subject_id').eq('student_id', user.id).lte('starts_at', now).gte('ends_at', now),
    sb.from('chats').select('id, title, status, waiting_since, last_message_at, subjects(name)').eq('student_id', user.id).order('last_message_at', { ascending: false }).limit(100),
  ]);
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => o.subject_id));
  const ids = [...new Set([...(ovs || []).filter((o) => o.state === 'open' || o.state === 'all').map((o) => o.subject_id), ...(subsc || []).map((s) => s.subject_id)])].filter((id) => !locked.has(id));
  const { data: subjects } = ids.length ? await sb.from('subjects').select('id, name').in('id', ids).order('name') : { data: [] };
  const open = (chats || []).filter((c) => c.status === 'open');
  const ended = (chats || []).filter((c) => c.status !== 'open');
  const Row = ({ c }) => (
    <Link className={`chatrow ${c.status === 'open' ? '' : 'ended'}`} href={`/ask/${c.id}`}>
      <span className="body"><b>{c.title}</b><span className="small mut">{c.subjects?.name} · {ago(c.last_message_at, lang)}</span></span>
      {c.status !== 'open' ? <span className="tag">{t('Closed', 'مغلقة')}</span> : c.waiting_since ? <span className="tag or">{t('Awaiting reply', 'بانتظار الرد')}</span> : <span className="tag ok">{t('Answered', 'تم الرد')}</span>}
    </Link>
  );
  return (
    <div className="band">
      <div className="wrap two">
        <div>
          <h2>{t('Questions', 'الأسئلة')}</h2>
          {subjects?.length ? <AskForm lang={lang} subjects={subjects} preset={ids.includes(sp?.s) ? sp.s : ''} />
            : <p className="panel">{t('You can ask questions once a course is opened for you.', 'يمكنك طرح الأسئلة بعد فتح كورس لك.')}</p>}
        </div>
        <div>
          <h3>{t('My chats', 'محادثاتي')}</h3>
          {!chats?.length && <p className="mut">{t('No chats yet.', 'لا توجد محادثات بعد.')}</p>}
          <div className="chatlist">{open.map((c) => <Row key={c.id} c={c} />)}</div>
          {ended.length > 0 && <>
            <h3 style={{ marginTop: 20 }}>{t('Closed chats', 'المحادثات المغلقة')}</h3>
            <div className="chatlist">{ended.map((c) => <Row key={c.id} c={c} />)}</div>
          </>}
        </div>
      </div>
    </div>
  );
}
