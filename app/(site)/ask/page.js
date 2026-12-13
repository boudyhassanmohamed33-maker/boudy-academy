import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import AskForm from './AskForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'اسأل' };

const ago = (d) => new Date(d).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// The student's chats, like WhatsApp: each chat has a name, and old chats stay here to go back to.
// Asking is possible only in subjects that are opened for the student (checked again in the database).
export default async function Ask({ searchParams }) {
  const { sb, user, profile } = await requireStudent();
  const sp = await searchParams;
  if (profile.role !== 'student') {
    return <div className="band"><div className="wrap"><p className="panel">الشات بتاع الطلبة. ردود الفريق من <Link href="/staff/chats">لوحة الفريق</Link>.</p></div></div>;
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
      <span><b>{c.title}</b><span className="small mut">{c.subjects?.name} · {ago(c.last_message_at)}</span></span>
      {c.status !== 'open' ? <span className="tag">الجلسة انتهت</span> : c.waiting_since ? <span className="tag or">مستني الرد</span> : <span className="tag ok">اتردّ عليك</span>}
    </Link>
  );
  return (
    <div className="band wz">
      <Wm style={{ color: '#fc7300', opacity: 0.06, width: 420, aspectRatio: '377/340', bottom: -60, left: -80, transform: 'rotate(-10deg)' }} />
      <div className="wrap two">
        <div>
          <h2>اسأل</h2>
          <p className="mut">افتح شات باسم، واكتب أو ابعت صورة أو فويس. المدرس أو حد من التيم هيرد عليك هنا.</p>
          {subjects?.length ? <AskForm subjects={subjects} preset={ids.includes(sp?.s) ? sp.s : ''} />
            : <p className="panel">مش هتقدر تسأل لسه. أول ما المدرس يفتح لك مادة، تقدر تفتح شات فيها.</p>}
        </div>
        <div>
          <h3>شاتاتك</h3>
          {!chats?.length && <p className="mut">لسه ما فتحتش شات.</p>}
          <div className="chatlist">{open.map((c) => <Row key={c.id} c={c} />)}</div>
          {ended.length > 0 && <>
            <h3 style={{ marginTop: 20 }}>شاتات قديمة</h3>
            <div className="chatlist">{ended.map((c) => <Row key={c.id} c={c} />)}</div>
          </>}
        </div>
      </div>
    </div>
  );
}
