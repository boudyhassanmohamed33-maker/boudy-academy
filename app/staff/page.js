import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { scopeSubjects } from '@/lib/staff';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';

export default async function StaffHome() {
  const { sb, user, profile } = await requireStaff();
  // the assistant's whole job is the chats
  if (profile.role === 'assistant') redirect('/staff/chats');
  const admin = profile.role === 'admin';
  const paid = paymentsEnabled();
  const sq = await scopeSubjects(sb.from('subjects').select('id', { count: 'exact', head: true }), sb, user, profile);
  const [{ count: subjects }, { count: waiting }, { count: students }, { count: pays }, { count: team }] = await Promise.all([
    sq,
    // only chats this person may answer are visible (database rule)
    sb.from('chats').select('id', { count: 'exact', head: true }).eq('status', 'open').not('waiting_since', 'is', null),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
    paid ? sb.from('payments').select('id', { count: 'exact', head: true }).eq('method', 'manual').eq('status', 'pending') : { count: 0 },
    admin ? sb.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['teacher', 'assistant']) : { count: 0 },
  ]);
  const first = profile.full_name?.split(' ')[0];
  return (
    <>
      <section className="welcome">
        <div className="eyebrow2">Team area</div>
        <h1>Welcome back{first ? <>, <em>{first}</em></> : ''}</h1>
        <div className="rule" />
      </section>
      {!subjects ? (
        <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
          <div className="empty">
            <h3>{admin ? 'No courses yet' : 'No courses are assigned to you yet'}</h3>
            {admin ? <Link className="btn big" href="/staff/subjects/new">Add a course</Link> : <Link className="btn big" href="/staff/chats">Student chats{waiting ? ` (${waiting})` : ''}</Link>}
          </div>
        </div></div>
      ) : (
        <>
          <div className="bigcards">
            <Link className="bigcard c1" href="/staff/lesson/new">
              <div className="art"><Icon n="play" /></div>
              <h3>New lesson</h3>
              <Ar>أضف محاضرة جديدة بالفيديو والملفات</Ar>
              <span className="go">Add lesson <Icon n="arrow" /></span>
            </Link>
            <Link className="bigcard c2" href="/staff/chats">
              {waiting ? <span className="num">{waiting}</span> : null}
              <div className="art"><Icon n="chat" /></div>
              <h3>Student chats</h3>
              <Ar>{waiting ? 'توجد أسئلة في انتظار ردك' : 'تم الرد على جميع الأسئلة'}</Ar>
              <span className="go">Open chats <Icon n="arrow" /></span>
            </Link>
            <Link className="bigcard c3" href="/staff/students">
              <span className="num">{students || 0}</span>
              <div className="art"><Icon n="users" /></div>
              <h3>Students</h3>
              <Ar>إتاحة المواد والمحاضرات لكل طالب أو إغلاقها</Ar>
              <span className="go">Manage access <Icon n="arrow" /></span>
            </Link>
          </div>
          <div className="band" style={{ paddingTop: 8 }}><div className="wrap" style={{ maxWidth: 'none' }}>
            <div className="tiles">
              <Link className="tile" href="/staff/subjects"><Icon n="layers" />{admin ? 'Courses' : 'My courses'}<small>{subjects} {subjects === 1 ? 'course' : 'courses'}</small></Link>
              {paid && <Link className="tile" href="/staff/payments">{pays ? <span className="badge">{pays}</span> : null}<Icon n="money" />Payments<small>{pays ? `${pays} awaiting confirmation` : 'Transfer details and requests'}</small></Link>}
              {admin && <Link className="tile" href="/staff/accounts"><Icon n="key" />Accounts<small>Sign-in emails and passwords</small></Link>}
              {admin && <Link className="tile" href="/staff/team"><Icon n="team" />Team<small>{team || 0} {team === 1 ? 'member' : 'members'}</small></Link>}
              {admin && <Link className="tile" href="/staff/universities"><Icon n="book" />Universities<small>Manage the list</small></Link>}
            </div>
          </div></div>
        </>
      )}
    </>
  );
}
