import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import { paymentsEnabled } from '@/lib/site';
import { scopeSubjects } from '@/lib/staff';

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
  return (
    <div className="band wz">
      <Wm kind="tile" style={{ color: 'var(--ink)', opacity: 0.03 }} />
      <div className="wrap">
        <h2>أهلًا {profile.full_name?.split(' ')[0]} 👋</h2>
        <p className="mut">عايز تعمل إيه النهارده؟</p>
        {!subjects && admin ? (
          <div className="empty">
            <div className="em">📚</div>
            <h3>ابدأ بأول مادة</h3>
            <p className="mut">اكتب اسم المادة واختار ثانوية عامة أو الجامعة، وبعدها تضيف الحصص.</p>
            <Link className="btn big" href="/staff/subjects/new">➕ ضيف مادة</Link>
          </div>
        ) : !subjects ? (
          <div className="empty">
            <div className="em">📚</div>
            <h3>لسه مفيش مادة متسجلة باسمك</h3>
            <p className="mut">المدير هو اللي بيحدد كل مدرس نازل في أنهي مادة.</p>
            <Link className="btn big" href="/staff/chats">💬 شات الطلبة{waiting ? ` (${waiting})` : ''}</Link>
          </div>
        ) : (
          <div className="tiles">
            <Link className="tile main" href="/staff/lesson/new"><span className="em">🎬</span>حصة جديدة<small>لينك الفيديو والملفات في خطوات بسيطة</small></Link>
            <Link className="tile" href="/staff/chats">{waiting ? <span className="badge">{waiting}</span> : null}<span className="em">💬</span>شات الطلبة<small>{waiting ? `${waiting} مستني رد` : 'مفيش حد مستني'}</small></Link>
            {paid && <Link className="tile" href="/staff/payments">{pays ? <span className="badge">{pays}</span> : null}<span className="em">💰</span>الدفع<small>{pays ? `${pays} طلب اشتراك مستني تأكيدك` : 'أرقام التحويل والطلبات'}</small></Link>}
            <Link className="tile" href="/staff/subjects"><span className="em">📚</span>{admin ? 'المواد' : 'موادي'}<small>{subjects} مادة · المحتوى ومين مفتوحة له</small></Link>
            <Link className="tile" href="/staff/students"><span className="em">👥</span>الطلبة<small>{students || 0} طالب · افتح واقفل بالإيميل</small></Link>
            {admin && <Link className="tile" href="/staff/team"><span className="em">🧑‍🏫</span>فريق العمل<small>{team || 0} · المدرسين والأسستنت ومتابعة الردود</small></Link>}
            {admin && <Link className="tile" href="/staff/universities"><span className="em">🎓</span>الجامعات<small>ضيف جامعة جديدة</small></Link>}
          </div>
        )}
      </div>
    </div>
  );
}
