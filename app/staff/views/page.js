import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { decideViews } from '@/app/actions/views';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';
import RequestGuide from '@/components/RequestGuide';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Extra video views' };

// A student who used all the views of a lesson video (3 by default; the teacher sets it per lesson) asks for more.
// The admin, the course's teacher or an admin assistant decides: approve with how many more views, or decline.
export default async function Views({ searchParams }) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'teacher', 'manager'].includes(profile.role)) notFound();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const show = ['approved', 'rejected'].includes(sp?.show) ? sp.show : 'pending';
  const { data: rows } = await sb.from('view_requests')
    .select('id, status, note, extra, created_at, decided_at, lesson_id, lessons(title, max_views), subjects(name), student:profiles!view_requests_student_id_fkey(id, full_name, student_code, avatar_path, phone)')
    .eq('status', show).order('created_at', { ascending: show === 'pending' }).limit(300);
  const tabs = [['pending', t('Waiting', 'في الانتظار')], ['approved', t('Approved', 'تمت الموافقة')], ['rejected', t('Declined', 'المرفوضة')]];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Extra video views', 'طلبات مشاهدات إضافية')}</h2>
      <p className="small mut">{t('Each lesson video can be watched a set number of times (3 unless the teacher changes it on the lesson). After that the student asks here. Approving adds the views you choose to that lesson only.',
        'كل فيديو حصة له عدد مرات مشاهدة (3 ما لم يغيّره المدرس من صفحة الحصة). بعدها يرسل الطالب طلبًا هنا، والموافقة تضيف عدد المشاهدات الذي تختاره لهذه الحصة فقط.')}</p>
      <RequestGuide kind="views" />
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Link key={k} className={`btn sm ${show === k ? '' : 'ghost'}`} href={k === 'pending' ? '/staff/views' : `/staff/views?show=${k}`}>{l}</Link>)}
      </div>
      {!rows?.length && <p className="panel mut">{show === 'pending' ? t('No requests right now.', 'لا توجد طلبات الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href={`/staff/students/${r.student?.id}`} aria-label={t('Full profile', 'البيانات كاملة')}><Avatar id={r.student?.id} path={r.student?.avatar_path} name={r.student?.full_name} size={44} /></Link>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <Link href={`/staff/students/${r.student?.id}`} className="plink"><b>{r.student?.full_name || t('Student', 'طالب')}</b></Link> <code className="small" dir="ltr">{r.student?.student_code}</code>
              {r.student?.phone && <div className="small mut" dir="ltr">{r.student.phone}</div>}
              <div className="small"><b>{r.lessons?.title}</b> · {r.subjects?.name}</div>
              {r.note && <div className="small" style={{ whiteSpace: 'pre-wrap' }}>«{r.note}»</div>}
              <div className="small mut">{cairo(r.created_at, lang)}{r.extra ? ` · +${r.extra} ${t('views', 'مشاهدة')}` : ''}</div>
            </div>
            {r.status === 'pending' && (
              <span style={{ display: 'grid', gap: 6 }}>
                <form action={decideViews} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ok" value="1" />
                  <input name="extra" type="number" min="1" max="20" defaultValue="1" style={{ width: 64 }} aria-label={t('How many more views', 'عدد المشاهدات الإضافية')} />
                  <button className="btn sm">{t('Approve', 'موافقة')}</button>
                </form>
                <form action={decideViews}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="ok" value="0" /><button className="btn sm del">{t('Decline', 'رفض')}</button></form>
              </span>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
