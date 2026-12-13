import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { scopeSubjects } from '@/lib/staff';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import { markAlertsSeen } from '@/app/actions/manage';
import { cairo } from '@/lib/util';
import { getT } from '@/lib/lang';
import { trackName } from '@/lib/tracks';
import AssistantHome from './AssistantHome';

export default async function StaffHome() {
  const { sb, user, profile } = await requireStaff();
  // the science assistant gets his own home: the academy's tracks, waiting students and his hours, nothing else
  if (profile.role === 'assistant') { const { t } = await getT(); return <AssistantHome sb={sb} user={user} profile={profile} t={t} />; }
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
  const { lang, t } = await getT();
  const arr = <Icon n="arrow" className="i flipx" />;
  // a teacher sees exactly which university and course they work on
  const { data: mine } = admin ? { data: null } : await scopeSubjects(sb.from('subjects').select('id, name, universities(name, kind)').order('name'), sb, user, profile);
  return (
    <>
      <section className="welcome">
        <div className="eyebrow2">{t('Team area', 'منطقة الفريق')}</div>
        <h1>{t('Welcome back', 'مرحبًا بعودتك')}{first ? <>{t(', ', '، ')}<em>{first}</em></> : ''}</h1>
        <div className="rule" />
        {!!mine?.length && (
          <p className="mine">{t('Your courses:', 'كورساتك:')} {mine.map((s) => (
            <Link key={s.id} className="tag" href={`/staff/subjects/${s.id}`}>{s.name} · {trackName(s.universities, t)}</Link>
          ))}</p>
        )}
      </section>
      {!subjects ? (
        <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
          <div className="empty">
            <h3>{admin ? t('No courses yet', 'لا توجد كورسات بعد') : t('No courses are assigned to you yet', 'لم يُسند إليك أي كورس بعد')}</h3>
            {realAdmin ? <Link className="btn big" href="/staff/subjects/new">{t('Add a course', 'إضافة كورس')}</Link> : <Link className="btn big" href="/staff/chats">{t('Student chats', 'محادثات الطلاب')}{waiting ? ` (${waiting})` : ''}</Link>}
          </div>
        </div></div>
      ) : (
        <>
          <div className="bigcards">
            {profile.role === 'manager' ? (
            <Link className="bigcard c1" href="/staff/approvals">
              {pendingReq ? <span className="num">{pendingReq}</span> : null}
              <div className="art"><Icon n="check" /></div>
              <h3>{t('My requests', 'طلباتي')}</h3>
              <Ar>تغييراتك تنتظر موافقة المدير</Ar>
              <span className="go">{t('Open', 'فتح')} {arr}</span>
            </Link>
            ) : (
            <Link className="bigcard c1" href="/staff/lesson/new">
              <div className="art"><Icon n="play" /></div>
              <h3>{t('New lesson', 'درس جديد')}</h3>
              <Ar>أضف محاضرة جديدة بالفيديو والملفات</Ar>
              <span className="go">{t('Add lesson', 'إضافة درس')} {arr}</span>
            </Link>
            )}
            <Link className="bigcard c2" href="/staff/chats">
              {waiting ? <span className="num">{waiting}</span> : null}
              <div className="art"><Icon n="chat" /></div>
              <h3>{t('Student chats', 'محادثات الطلاب')}</h3>
              <Ar>{waiting ? 'توجد أسئلة في انتظار ردك' : 'تم الرد على جميع الأسئلة'}</Ar>
              <span className="go">{t('Open chats', 'فتح المحادثات')} {arr}</span>
            </Link>
            <Link className="bigcard c3" href="/staff/students">
              <span className="num">{students || 0}</span>
              <div className="art"><Icon n="users" /></div>
              <h3>{t('Students', 'الطلاب')}</h3>
              <Ar>إتاحة المواد والمحاضرات لكل طالب أو إغلاقها</Ar>
              <span className="go">{t('Manage access', 'إدارة الوصول')} {arr}</span>
            </Link>
          </div>
          <div className="band" style={{ paddingTop: 8 }}><div className="wrap" style={{ maxWidth: 'none' }}>
            <div className="tiles">
              <Link className="tile" href="/staff/subjects"><Icon n="layers" />{admin ? t('Courses', 'الكورسات') : t('My courses', 'كورساتي')}<small>{subjects} {t(subjects === 1 ? 'course' : 'courses', 'كورس')}</small></Link>
              <Link className="tile" href="/staff/exams"><Icon n="exam" />{t('Exams', 'الاختبارات')}<small>{t('Create, open and grade', 'إنشاء وفتح وتصحيح')}</small></Link>
              {paid && <Link className="tile" href="/staff/payments">{pays ? <span className="badge">{pays}</span> : null}<Icon n="money" />{t('Payments', 'المدفوعات')}<small>{pays ? t(`${pays} awaiting confirmation`, `${pays} بانتظار التأكيد`) : t('Transfer details and requests', 'بيانات التحويل والطلبات')}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/approvals">{pendingReq ? <span className="badge">{pendingReq}</span> : null}<Icon n="check" />{t('Approvals', 'الموافقات')}<small>{pendingReq ? t(`${pendingReq} waiting for you`, `${pendingReq} بانتظارك`) : t('Admin team requests', 'طلبات فريق الإدارة')}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/accounts"><Icon n="key" />{t('Accounts', 'الحسابات')}<small>{t('Lists, passwords, removed', 'القوائم وكلمات المرور والمحذوفون')}</small></Link>}
              {admin && <Link className="tile" href="/staff/team"><Icon n="team" />{t('Team', 'الفريق')}<small>{team || 0} {t(team === 1 ? 'member' : 'members', 'عضو')}</small></Link>}
              {admin && <Link className="tile" href="/staff/pay"><Icon n="money" />{t('Assistant pay', 'مستحقات المساعدين')}<small>{t('Sessions, balance, payouts', 'الجلسات والرصيد والصرف')}</small></Link>}
              {admin && <Link className="tile" href="/staff/review"><Icon n="chat" />{t('Chat review', 'مراجعة المحادثات')}<small>{t('Who answered, how fast', 'من ردّ وبأي سرعة')}</small></Link>}
              {admin && <Link className="tile" href="/sales"><Icon n="megaphone" />{t('Sales', 'المبيعات')}<small>{t('Groups, contacts, ideas', 'المجموعات وجهات الاتصال والأفكار')}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/support"><Icon n="help" />{t('Support numbers', 'أرقام الدعم')}<small>{t('WhatsApp and phone for students', 'واتساب وهاتف للطلاب')}</small></Link>}
              {realAdmin && <Link className="tile" href="/staff/universities"><Icon n="book" />{t('Universities', 'الجامعات')}<small>{t('Manage the list', 'إدارة القائمة')}</small></Link>}
            </div>
            {admin && alerts?.length > 0 && (
              <div className="panel" style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0 }}>{t('Device alerts', 'تنبيهات الأجهزة')}</h3>
                  {realAdmin && <form action={markAlertsSeen}><button className="btn sm ghost" style={{ color: 'var(--ink)' }}>{t('Mark all seen', 'تعليم الكل كمقروء')}</button></form>}
                </div>
                <ul className="small" style={{ margin: '8px 0 0', paddingInlineStart: 18 }}>
                  {alerts.map((a) => <li key={a.id}><Link href={`/staff/students?s=${a.student_id}`}>{a.message}</Link> · {cairo(a.created_at, lang)}</li>)}
                </ul>
              </div>
            )}
          </div></div>
        </>
      )}
    </>
  );
}
