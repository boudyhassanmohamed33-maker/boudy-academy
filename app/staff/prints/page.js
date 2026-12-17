import Link from 'next/link';
import RequestGuide from '@/components/RequestGuide';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { decidePrint } from '@/app/actions/print';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Print requests' };

// Students ask to print one PDF file at a time. The admin (every course) or the course's teacher (his own courses)
// approves or declines. One approval = one print: after printing, the request shows as "Printed" and a second print
// needs a new request and a new approval. Clicking the student opens the full profile.
export default async function Prints({ searchParams }) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'teacher', 'manager'].includes(profile.role)) notFound();
  if (profile.role === 'manager') { const { data: on } = await sb.rpc('manager_can', { p_key: 'prints' }); if (!on) notFound(); }
  const { lang, t } = await getT();
  const sp = await searchParams;
  const show = ['approved', 'used', 'rejected'].includes(sp?.show) ? sp.show : 'pending';
  const { data: rows } = await sb.from('print_requests')
    .select('id, status, created_at, decided_at, used_at, file_kind, file_id, file_title, subjects(name), student:profiles!print_requests_student_id_fkey(id, full_name, student_code, avatar_path, phone, whatsapp)')
    .eq('status', show).order('created_at', { ascending: show === 'pending' }).limit(300);
  const tabs = [['pending', t('Waiting', 'في الانتظار')], ['approved', t('Can print once', 'مسموح بطباعة واحدة')], ['used', t('Printed', 'تمت الطباعة')], ['rejected', t('Declined', 'المرفوضة')]];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Print requests', 'طلبات الطباعة')}</h2>
      <RequestGuide kind="print" />
      <p className="small mut">{t('Requests are for university students only. A university student asks for one PDF file; one approval allows printing that file once, and printing again needs a new request. Every printed page carries the student code and the academy logo at the top-left. Prep and secondary students print freely with no request; their pages carry the academy logo only, with no student code. The admin and the course teacher can decide. Click the student to see the full profile.',
        'الطلبات لطلاب الجامعات فقط. يطلب طالب الجامعة طباعة ملف PDF واحد، والموافقة تتيح طباعته مرة واحدة، وللطباعة مرة أخرى يرسل طلبًا جديدًا. تحمل كل صفحة مطبوعة كود الطالب ولوجو الأكاديمية أعلى اليسار. طلاب الإعدادي والثانوي يطبعون مباشرة دون طلب، وتحمل صفحاتهم لوجو الأكاديمية فقط دون كود الطالب. يحق للأدمن ومدرس الكورس الموافقة. اضغط على الطالب لعرض بياناته كاملة.')}</p>
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Link key={k} className={`btn sm ${show === k ? '' : 'ghost'}`} href={k === 'pending' ? '/staff/prints' : `/staff/prints?show=${k}`}>{l}</Link>)}
      </div>
      {!rows?.length && <p className="panel mut">{show === 'pending' ? t('No requests right now.', 'لا توجد طلبات الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href={`/staff/students/${r.student?.id}`} aria-label={t('Full profile', 'البيانات كاملة')}><Avatar id={r.student?.id} path={r.student?.avatar_path} name={r.student?.full_name} size={44} /></Link>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <Link href={`/staff/students/${r.student?.id}`} className="plink"><b>{r.student?.full_name || t('Student', 'طالب')}</b></Link> <code className="small" dir="ltr">{r.student?.student_code}</code>
              {(r.student?.phone || r.student?.whatsapp) && <div className="small mut" dir="ltr">{r.student?.phone}{r.student?.whatsapp ? ` · WhatsApp ${r.student.whatsapp}` : ''}</div>}
              <div className="small"><b>{r.file_id ? (r.file_title || t('PDF file', 'ملف PDF')) : t('All files of the course (older request)', 'كل ملفات الكورس (طلب قديم)')}</b></div>
              <div className="small mut">{r.subjects?.name}</div>
              <div className="small mut">{t('Asked', 'طلب')} {cairo(r.created_at, lang)}{r.decided_at ? ` · ${t('Decided', 'تم القرار')} ${cairo(r.decided_at, lang)}` : ''}{r.used_at ? ` · ${t('Printed', 'طُبع')} ${cairo(r.used_at, lang)}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {r.status !== 'approved' && (
                <form action={decidePrint}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="approved" />
                  <button className="btn sm" type="submit">{r.status === 'used' ? t('Allow one more print', 'السماح بطباعة أخرى') : t('Approve', 'موافقة')}</button></form>
              )}
              {(r.status === 'pending' || r.status === 'approved') && (
                <form action={decidePrint}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="rejected" />
                  <button className="btn sm ghost" type="submit">{r.status === 'approved' ? t('Take back', 'سحب الإذن') : t('Decline', 'رفض')}</button></form>
              )}
            </div>
          </div>
        ))}
      </div>
    </div></div>
  );
}
