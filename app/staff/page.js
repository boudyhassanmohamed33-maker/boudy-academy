import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import { paymentsEnabled } from '@/lib/site';

export default async function StaffHome() {
  const { sb, user, profile } = await requireStaff();
  const admin = profile.role === 'admin';
  const paid = paymentsEnabled();
  let sq = sb.from('subjects').select('id', { count: 'exact', head: true });
  if (!admin) sq = sq.eq('teacher_id', user.id);
  const [{ count: subjects }, { count: open }, { count: students }, { count: pays }] = await Promise.all([
    sq,
    sb.from('questions').select('id', { count: 'exact', head: true }).eq('status', 'open'),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'student'),
    // only payments for this teacher's own subjects are visible (database rule)
    paid ? sb.from('payments').select('id', { count: 'exact', head: true }).eq('method', 'manual').eq('status', 'pending') : { count: 0 },
  ]);
  return (
    <div className="band wz">
      <Wm kind="tile" style={{ color: 'var(--ink)', opacity: 0.03 }} />
      <div className="wrap">
        <h2>أهلًا {profile.full_name?.split(' ')[0]} 👋</h2>
        <p className="mut">عايز تعمل إيه النهارده؟</p>
        {!subjects ? (
          <div className="empty">
            <div className="em">📚</div>
            <h3>ابدأ بأول مادة</h3>
            <p className="mut">{paid ? 'اكتب اسم المادة وسعرها، وبعدها تضيف الحصص.' : 'اكتب اسم المادة، وبعدها تضيف الحصص.'}</p>
            <Link className="btn big" href="/staff/subjects/new">➕ ضيف مادة</Link>
          </div>
        ) : (
          <div className="tiles">
            <Link className="tile main" href="/staff/lesson/new"><span className="em">🎬</span>حصة جديدة<small>لينك الفيديو والملفات في خطوات بسيطة</small></Link>
            {paid && <Link className="tile" href="/staff/payments">{pays ? <span className="badge">{pays}</span> : null}<span className="em">💰</span>الدفع<small>{pays ? `${pays} طلب اشتراك مستني تأكيدك` : 'أرقام التحويل والطلبات'}</small></Link>}
            <Link className="tile" href="/staff/subjects"><span className="em">📚</span>موادي<small>{subjects} مادة · {paid ? 'الأسعار والمحتوى' : 'المحتوى ومين مفتوحة له'}</small></Link>
            <Link className="tile" href="/staff/questions">{open ? <span className="badge">{open}</span> : null}<span className="em">💬</span>أسئلة الطلبة<small>{open ? `${open} مستنية رد` : 'مفيش أسئلة مستنية'}</small></Link>
            <Link className="tile" href="/staff/students"><span className="em">👥</span>الطلبة<small>{students || 0} طالب · افتح واقفل بالإيميل</small></Link>
            <Link className="tile" href="/staff/universities"><span className="em">🎓</span>الجامعات<small>ضيف جامعة جديدة</small></Link>
            {admin && <Link className="tile" href="/staff/teachers"><span className="em">🧑‍🏫</span>المدرسين<small>حسابات المدرسين</small></Link>}
          </div>
        )}
      </div>
    </div>
  );
}
