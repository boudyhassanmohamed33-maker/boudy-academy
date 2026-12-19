import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { teacherCollects } from '@/lib/staff';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { cairo, cairoDate } from '@/lib/util';
import { waLink } from '@/lib/support';
import { trackName } from '@/lib/tracks';
import { REQ_STATUS, reqItem, reqWaText } from '@/lib/accessReq';
import RequestActions from '../RequestActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Access request' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One access request: the student's registered details (email, phone, guardian, track…), quick contact,
// and the status. The database shows the request only to the admin, the admin team and the course's teacher.
export default async function RequestPage({ params }) {
  const { id } = await params;
  if (!UUID.test(String(id))) notFound();
  const { sb, profile } = await requireViewer();
  const { lang, t } = await getT();
  // round 32: a teacher who does not collect the money does not see request details (the admin opens courses)
  if (profile.role === 'teacher' && !(await teacherCollects(sb, profile))) notFound();
  const { data: r } = await sb.from('access_requests')
    .select('id, status, note, created_at, contacted_at, contacted_by, decided_at, decided_by, student_id, subject_id, subjects(name), lessons(title), reviews(title)')
    .eq('id', id).maybeSingle();
  if (!r) notFound();
  const ad = supabaseAdmin();
  const staffIds = [r.contacted_by, r.decided_by].filter(Boolean);
  const [{ data: s }, { data: staff }, { data: past }] = await Promise.all([
    ad.from('profiles').select('id, full_name, student_code, email, phone, whatsapp, avatar_path, guardian_name, guardian_phone, city, school_name, grade, faculty, study_year, created_at, university_id, universities(name, kind)').eq('id', r.student_id).maybeSingle(),
    staffIds.length ? ad.from('profiles').select('id, full_name').in('id', staffIds) : { data: [] },
    sb.from('access_requests').select('id, status, created_at, subjects(name), lessons(title), reviews(title)').eq('student_id', r.student_id).neq('id', r.id).order('created_at', { ascending: false }).limit(10),
  ]);
  const nameOf = Object.fromEntries((staff || []).map((p) => [p.id, p.full_name]));
  const st = REQ_STATUS[r.status] || REQ_STATUS.new;
  const item = reqItem(r, t);
  // a teacher approves only when he takes the money from his students himself
  const canDecide = profile.role === 'admin' || (profile.role === 'teacher' && (await sb.rpc('can_open_access', { sid: r.subject_id })).data === true);
  const canMessage = profile.role === 'admin' || profile.role === 'manager';
  const Row = ({ k, v, ltr }) => (v ? <div className="kvrow"><span className="mut small">{k}</span><span dir={ltr ? 'ltr' : 'auto'}>{v}</span></div> : null);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <Link className="back" href="/staff/requests" style={{ color: 'var(--mut)' }}>{t('‹ Access requests', '‹ طلبات فتح الكورسات')}</Link>
      <div className="sechead" style={{ marginTop: 8 }}>
        <div>
          <h2 style={{ margin: 0 }}>{s?.full_name || t('Student', 'طالب')} {s?.student_code ? <code dir="ltr">{s.student_code}</code> : null}</h2>
          <span className="small" dir="auto">{item}</span>
        </div>
        <span className={`tag ${st[2]}`}>{t(st[0], st[1])}</span>
      </div>
      <p className="small mut" style={{ marginTop: 0 }}>
        {t('Asked', 'وقت الطلب')}: {cairo(r.created_at, lang)}
        {r.contacted_at ? ` · ${t('Contacted', 'تم التواصل')}: ${cairo(r.contacted_at, lang)}${nameOf[r.contacted_by] ? ` (${nameOf[r.contacted_by]})` : ''}` : ''}
        {r.decided_at ? ` · ${t(st[0], st[1])}: ${cairo(r.decided_at, lang)}${nameOf[r.decided_by] ? ` (${nameOf[r.decided_by]})` : ''}` : ''}
      </p>
      <div className="pacts" style={{ margin: '12px 0' }}>
        {s?.phone && <a className="btn" href={`tel:${s.phone}`}>{t('Call', 'اتصال')}</a>}
        {s?.phone && <a className="btn ghost" href={waLink(s.whatsapp || s.phone, reqWaText(lang, s.full_name, item))} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
        {canMessage && <Link className="btn ghost" href={`/staff/broadcast?to=${r.student_id}`}>{t('Send a message', 'إرسال رسالة')}</Link>}
        {s?.email && <a className="btn ghost" href={`mailto:${s.email}`}>{t('Email', 'بريد')}</a>}
        {s && <Link className="btn ghost" href={`/staff/students/${r.student_id}`}>{t('Full profile', 'البيانات كاملة')}</Link>}
      </div>
      <RequestActions id={r.id} status={r.status} note={r.note} canDecide={canDecide} />
      <div className="panel kvlist">
        <h3 style={{ marginTop: 0 }}>{t('Student details', 'بيانات الطالب')}</h3>
        {!s && <p className="mut">{t('This account was removed.', 'تم حذف هذا الحساب.')}</p>}
        <Row k={t('Student code', 'كود الطالب')} v={s?.student_code} ltr />
        <Row k={t('Email', 'البريد الإلكتروني')} v={s?.email} ltr />
        <Row k={t('Phone', 'رقم الهاتف')} v={s?.phone} ltr />
        <Row k={t('WhatsApp', 'واتساب')} v={s?.whatsapp} ltr />
        <Row k={t('Guardian', 'ولي الأمر')} v={s?.guardian_name} />
        <Row k={t('Guardian phone', 'رقم ولي الأمر')} v={s?.guardian_phone} ltr />
        <Row k={t('Track', 'المسار')} v={s?.universities ? trackName(s.universities, t) : ''} />
        <Row k={t('Faculty', 'الكلية')} v={s?.faculty} />
        <Row k={t('Year', 'السنة')} v={s?.study_year || s?.grade} />
        <Row k={t('School', 'المدرسة')} v={s?.school_name} />
        <Row k={t('City', 'المدينة')} v={s?.city} />
        <Row k={t('Joined', 'تاريخ التسجيل')} v={s?.created_at ? cairoDate(s.created_at, lang) : ''} />
      </div>
      {!!past?.length && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Earlier requests from this student', 'طلبات سابقة لنفس الطالب')}</h3>
          {past.map((p) => (
            <div key={p.id} className="small" style={{ padding: '4px 0' }}>
              <Link href={`/staff/requests/${p.id}`} dir="auto">{reqItem(p, t)}</Link> · {cairo(p.created_at, lang)} · {t(...(REQ_STATUS[p.status] || REQ_STATUS.new).slice(0, 2))}
            </div>
          ))}
        </div>
      )}
    </div></div>
  );
}
