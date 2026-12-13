import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { decidePrint } from '@/app/actions/print';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Print requests' };

// Students ask to print one PDF file at a time. Only the admin approves or declines (per student, per file).
export default async function Prints({ searchParams }) {
  const { sb } = await requireAdmin();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const show = ['approved', 'rejected'].includes(sp?.show) ? sp.show : 'pending';
  const { data: rows } = await sb.from('print_requests')
    .select('id, status, created_at, decided_at, file_kind, file_id, file_title, subjects(name), student:profiles!print_requests_student_id_fkey(id, full_name, student_code, avatar_path)')
    .eq('status', show).order('created_at', { ascending: show === 'pending' }).limit(300);
  const tabs = [['pending', t('Waiting', 'في الانتظار')], ['approved', t('Can print', 'مسموح لهم')], ['rejected', t('Declined', 'المرفوضة')]];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Print requests', 'طلبات الطباعة')}</h2>
      <p className="small mut">{t('Printing is closed by default. A student asks for one PDF file, and approving opens printing for that file only. Every printed page carries their student code. You can take it back at any time.',
        'الطباعة مقفولة افتراضيًا. الطالب يطلب ملف PDF معين، وموافقتك تفتح الطباعة للملف ده بس. كل صفحة مطبوعة عليها كود الطالب، وتقدر تسحب الإذن في أي وقت.')}</p>
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Link key={k} className={`btn sm ${show === k ? '' : 'ghost'}`} href={k === 'pending' ? '/staff/prints' : `/staff/prints?show=${k}`}>{l}</Link>)}
      </div>
      {!rows?.length && <p className="panel mut">{show === 'pending' ? t('No requests right now.', 'لا توجد طلبات الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Avatar id={r.student?.id} path={r.student?.avatar_path} name={r.student?.full_name} size={44} />
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <b>{r.student?.full_name || t('Student', 'طالب')}</b> <code className="small" dir="ltr">{r.student?.student_code}</code>
              <div className="small"><b>{r.file_id ? (r.file_title || t('PDF file', 'ملف PDF')) : t('All files of the course (older request)', 'كل ملفات الكورس (طلب قديم)')}</b></div>
              <div className="small mut">{r.subjects?.name}</div>
              <div className="small mut">{t('Asked', 'طلب')} {cairo(r.created_at, lang)}{r.decided_at ? ` · ${t('Decided', 'تم القرار')} ${cairo(r.decided_at, lang)}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {r.status !== 'approved' && (
                <form action={decidePrint}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="approved" />
                  <button className="btn sm" type="submit">{t('Approve', 'موافقة')}</button></form>
              )}
              {r.status !== 'rejected' && (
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
