import Link from 'next/link';
import RequestGuide from '@/components/RequestGuide';
import { requireViewer } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { waLink } from '@/lib/support';
import { REQ_STATUS, reqItem, reqWaText } from '@/lib/accessReq';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Access requests' };

// Students who tapped "Request access" on a locked course, lecture or review. The admin and the admin team see
// all of them; a teacher sees the requests for his own courses. Each one: student code and name, what they
// asked for, and quick call / WhatsApp. "Contacted" tells the team someone already called.
export default async function Requests({ searchParams }) {
  const { sb, user, profile } = await requireViewer();
  const { lang, t } = await getT();
  const sp = (await searchParams) || {};
  const show = ['contacted', 'approved', 'declined', 'all'].includes(sp.show) ? sp.show : 'new';
  const mine = sp.mine === '1' && profile.role === 'admin';
  let q = sb.from('access_requests').select('id, status, created_at, contacted_at, student_id, subject_id, subjects(name, teacher_id), lessons(title), reviews(title)')
    .order('created_at', { ascending: show === 'new' }).limit(300);
  if (show !== 'all') q = q.eq('status', show);
  if (mine) {
    const { data: ss } = await sb.from('staff_subjects').select('subject_id').eq('staff_id', user.id);
    const { data: own } = await sb.from('subjects').select('id').eq('teacher_id', user.id);
    const ids = [...new Set([...(ss || []).map((x) => x.subject_id), ...(own || []).map((x) => x.id)])];
    q = q.in('subject_id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  }
  const { data: rows } = await q;
  const sids = [...new Set((rows || []).map((r) => r.student_id))];
  // student details for the team (read on the server after the role check above)
  const { data: studs } = sids.length ? await supabaseAdmin().from('profiles').select('id, full_name, student_code, phone').in('id', sids) : { data: [] };
  const who = Object.fromEntries((studs || []).map((s) => [s.id, s]));
  const base = mine ? '/staff/requests?mine=1' : '/staff/requests';
  const tabs = [['new', t('New', 'جديدة')], ['contacted', t('Contacted', 'تم التواصل')], ['approved', t('Approved', 'تمت الموافقة')], ['declined', t('Declined', 'مرفوضة')], ['all', t('All', 'الكل')]];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 940 }}>
      <h2>{t('Access requests', 'طلبات فتح الكورسات')}</h2>
      <RequestGuide kind="access" />
      <p className="small mut">{t('Students who asked to open a course, a lecture or a review. Call or message them, then mark the request as contacted so nobody calls twice.',
        'طلاب طلبوا فتح كورس أو محاضرة أو مراجعة. تواصل معهم ثم حدّد الطلب "تم التواصل" حتى لا يتكرر الاتصال.')}</p>
      <div style={{ display: 'flex', gap: 8, margin: '10px 0 16px', flexWrap: 'wrap' }}>
        {tabs.map(([k, l]) => <Link key={k} className={`btn sm ${show === k ? '' : 'ghost'}`} href={k === 'new' ? base : `${base}${mine ? '&' : '?'}show=${k}`}>{l}</Link>)}
      </div>
      {!rows?.length && <p className="panel mut">{show === 'new' ? t('No new requests right now.', 'لا توجد طلبات جديدة الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p>}
      <div className="reqlist">
        {(rows || []).map((r) => {
          const s = who[r.student_id] || {};
          const st = REQ_STATUS[r.status] || REQ_STATUS.new;
          const item = reqItem(r, t);
          return (
            <div className="panel reqrow" key={r.id}>
              <Link href={`/staff/requests/${r.id}`} className="reqmain">
                <b>{s.full_name || t('Student', 'طالب')}</b> {s.student_code ? <code dir="ltr">{s.student_code}</code> : null}
                <span className="small" style={{ display: 'block' }} dir="auto">{item}</span>
                <span className="small mut">{cairo(r.created_at, lang)}</span>
              </Link>
              <span className="reqside">
                <span className={`tag ${st[2]}`}>{t(st[0], st[1])}</span>
                {s.phone && <a className="btn sm ghost" href={`tel:${s.phone}`}>{t('Call', 'اتصال')}</a>}
                {s.phone && <a className="btn sm ghost" href={waLink(s.phone, reqWaText(lang, s.full_name, item))} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                <Link className="btn sm ghost" href={`/staff/students/${r.student_id}`}>{t('Full profile', 'البيانات كاملة')}</Link>
                <Link className="btn sm" href={`/staff/requests/${r.id}`}>{t('Open', 'فتح')}</Link>
              </span>
            </div>
          );
        })}
      </div>
    </div></div>
  );
}
