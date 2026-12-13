import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { scopeSubjects } from '@/lib/staff';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import { markAlertsSeen } from '@/app/actions/manage';
import { cairo } from '@/lib/util';

export default async function StaffHome() {
  const { sb, user, profile } = await requireStaff();
  // the assistant's whole job is the chats
  if (profile.role === 'assistant') redirect('/staff/chats');
  const admin = profile.role === 'admin' || profile.role === 'manager';
  const realAdmin = profile.role === 'admin';
  const paid = paymentsEnabled();
  const sq = await scopeSubjects(sb.from('subjects').select('id', { count: 'exact', head: true }), sb, user, profile);
  const [{ count: subjects }, { count: waiting }, { count: students }, { count: pays }, { count: team }] = await Promise.all([
    sq,
    // only chats this person may answer are visible (database rule)
    sb.from('chats').select('id', { count: 'exact', head: true }).eq('status', 'open').not('waiting_since', 'is', null),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student').eq('is_test', false),
    paid ? sb.from('payments').select('id', { count: 'exact', head: true }).eq('method', 'manual').eq('status', 'pending') : { count: 0 },
    admin ? sb.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['teacher', 'assistant', 'manager', 'sales']).is('removed_at', null).eq('is_test', false) : { count: 0 },
  ]);
  const [{ count: pendingReq }, { data: alerts }] = await Promise.all([
    admin ? sb.from('change_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending') : { count: 0 },
    admin ? sb.from('admin_alerts').select('id, kind, message, created_at, student_id').eq('seen', false).order('created_at', { ascending: false }).limit(10) : { data: [] },
  ]);
  const first = profile.full_name?.split(' ')[0];
  // a teacher sees exactly which university and course they work on
  const { data: mine } = admin ? { data: null } : await scopeSubjects(sb.from('subjects').select('id, name, universities(name, kind)').order('name'), sb, user, profile);
  return (
    <>
      <section className="welcome">
        <div className="eyebrow2">Team area</div>
        <h1>Welcome back{first ? <>, <em>{first}</em></> : ''}</h1>
        <div className="rule" />
        {!!mine?.length && (
          <p className="mine">Your courses: {mine.map((s) => (
            <Link key={s.id} className="tag" href={`/staff/subjects/${s.id}`}>{s.name} · {s.universities?.kind === 'school' ? 'Thanaweya Amma' : s.universities?.name}</Link>
          ))}</p>
        )}
      </section>
      {!subjects ? (
        <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
          <div className="empty">
            <h3>{admin ? 'No courses yet' : 'No courses are assigned to you yet'}</h3>
            {realAdmin ? <Link className="btn big" href="/staff/subjects/new">Add a course</Link> : <Link className="btn big" href="/staff/chats">Student chats{waiting ? ` (${waiting})` : ''}</Link>}
          </div>
        </div></div>
      ) : (
        <>
          <div className="bigcards">
            {profile.role === 'manager' ? (
            <Link className="bigcard c1" href="/staff/approvals">
              {pendingReq ? <span className="num">{pendingReq}</span> : null}
              <div className="art"><Icon n="check" /></div>
              <h3>My requests</h3>
              <Ar>تغييراتك تنتظر موافقة المدير</Ar>
              <span className="go">Open <Icon n="arrow" /></span>
            </Link>
            ) : (
            <Link className="bigcard c1" href="/staff/lesson/new">
              <div className="art"><Icon n="play" /></div>
              <h3>New lesson</h3>
              <Ar>أضف محاضرة جديدة بالفيديو والملفات</Ar>
              <span className="go">Add lesson <Icon n="arrow" /></span>
            </Link>
            )}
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
              <Link className="tile" href="/staff/exams"><Icon n="exam" />Exams<small>Create, open and grade</small></Link>
              {paid && <Link className="tile" href="/staff/payments">{pays ? <span className="badge">{pays}</span> : null}<Icon n="money" />Payments<small>{pays ? `${pays} awaiting confirmation` : 'Transfer details and requests'}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/approvals">{pendingReq ? <span className="badge">{pendingReq}</span> : null}<Icon n="check" />Approvals<small>{pendingReq ? `${pendingReq} waiting for you` : 'Admin team requests'}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/accounts"><Icon n="key" />Accounts<small>Lists, passwords, removed</small></Link>}
              {admin && <Link className="tile" href="/staff/team"><Icon n="team" />Team<small>{team || 0} {team === 1 ? 'member' : 'members'}</small></Link>}
              {admin && <Link className="tile" href="/staff/pay"><Icon n="money" />Assistant pay<small>Sessions, balance, payouts</small></Link>}
              {admin && <Link className="tile" href="/staff/review"><Icon n="chat" />Chat review<small>Who answered, how fast</small></Link>}
              {admin && <Link className="tile" href="/sales"><Icon n="megaphone" />Sales<small>Groups, contacts, ideas</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/support"><Icon n="help" />Support numbers<small>WhatsApp and phone for students</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/universities"><Icon n="book" />Universities<small>Manage the list</small></Link>}
            </div>
            {admin && alerts?.length > 0 && (
              <div className="panel" style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0 }}>Device alerts</h3>
                  {realAdmin && <form action={markAlertsSeen}><button className="btn sm ghost" style={{ color: 'var(--ink)' }}>Mark all seen</button></form>}
                </div>
                <ul className="small" style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>
                  {alerts.map((a) => <li key={a.id}><Link href={`/staff/students?s=${a.student_id}`}>{a.message}</Link> · {cairo(a.created_at)}</li>)}
                </ul>
              </div>
            )}
          </div></div>
        </>
      )}
    </>
  );
}
