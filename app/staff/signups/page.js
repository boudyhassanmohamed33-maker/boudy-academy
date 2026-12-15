import Link from 'next/link';
import RequestGuide from '@/components/RequestGuide';
import ActForm from '@/components/ActForm';
import { setParentEmail } from '@/app/actions/mail';
import { requireAdminOrManager } from '@/lib/auth';
import { decideSignup } from '@/app/actions/signups';
import { cairo } from '@/lib/util';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import { packageText } from '@/lib/tracks';
import Avatar from '@/components/Avatar';
import { waLink } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'New sign-ups' };

// School and preparatory students wait here until the admin or the admin assistant approves them; university students go in at once.
export default async function Signups({ searchParams }) {
  const { lang, t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const { sb, profile } = await requireAdminOrManager();
  // the admin assistant accepts or declines only while a "Follow sign-ups" task from the admin is running
  const canDecide = profile.role === 'admin' || (await sb.rpc('task_grant_active', { p_kind: 'signups' })).data === true;
  const sp = await searchParams;
  const show = sp?.show === 'rejected' ? 'rejected' : 'pending';
  const { data: rows } = await sb.from('profiles')
    .select('id, full_name, phone, whatsapp, email, parent_email, guardian_name, guardian_phone, school_name, city, study_year, faculty, student_code, avatar_path, created_at, universities(name, kind)')
    .eq('role', 'student').eq('approval', show).is('removed_at', null).order('created_at').limit(200);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>
      <h2>{t('New sign-ups', 'التسجيلات الجديدة')}</h2>
      <p className="small mut">{t('Thanaweya Amma and preparatory students wait here until someone on the team calls them (or WhatsApps them), checks their details and approves them. University students go in straight away.', 'طلاب الثانوية العامة والإعدادي ينتظرون هنا حتى يتصل بهم أحد من الفريق (أو يراسلهم واتساب) ويتأكد من بياناتهم ويوافق عليهم. طلاب الجامعة يدخلون مباشرة.')}</p>
      <div className="tabs" style={{ display: 'flex', gap: 8, margin: '10px 0 16px' }}>
        <Link className={`btn sm ${show === 'pending' ? '' : 'ghost'}`} href="/staff/signups">{t('Waiting', 'في الانتظار')}</Link>
        <Link className={`btn sm ${show === 'rejected' ? '' : 'ghost'}`} href="/staff/signups?show=rejected">{t('Declined', 'المرفوضة')}</Link>
      </div>
      {!canDecide && <p className="panel small">{t('You can see the sign-ups. Accepting or declining opens when the admin gives you a "Follow sign-ups" task, for its dates only.', 'يمكنك الاطلاع على التسجيلات. القبول أو الرفض يُتاح عندما يسند إليك المدير مهمة «متابعة التسجيلات»، وخلال مدتها فقط.')}</p>}
      {!rows?.length && <p className="panel mut">{show === 'pending' ? t('No one is waiting right now.', 'لا يوجد أحد في الانتظار الآن.') : t('No declined sign-ups.', 'لا توجد تسجيلات مرفوضة.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(rows || []).map((r) => (
          <div className="panel" key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Link href={`/staff/students/${r.id}`} aria-label={t('Full profile', 'البيانات كاملة')}><Avatar id={r.id} path={r.avatar_path} name={r.full_name} size={48} /></Link>
            <div style={{ flex: '1 1 260px', minWidth: 0 }}>
              <Link href={`/staff/students/${r.id}`} className="plink"><b>{r.full_name}</b></Link> <code className="small" dir="ltr">{r.student_code}</code>
              <div className="small mut">{packageText(r, r.universities, t)}{r.school_name ? ` · ${r.school_name}` : ''}{r.city ? ` · ${r.city}` : ''}</div>
              <div className="small"><a href={`tel:${r.phone}`} dir="ltr">{r.phone}</a>{r.phone && <> · <a href={waLink(r.whatsapp || r.phone)} target="_blank" rel="noopener noreferrer">WhatsApp{r.whatsapp && r.whatsapp !== r.phone ? <> <span dir="ltr">{r.whatsapp}</span></> : null}</a></>} · <span dir="ltr">{r.email}</span></div>
              {(r.guardian_name || r.guardian_phone) && <div className="small mut">{t('Guardian', 'ولي الأمر')}: {r.guardian_name} {r.guardian_phone && <><a href={`tel:${r.guardian_phone}`} dir="ltr">{r.guardian_phone}</a> · <a href={waLink(r.guardian_phone)} target="_blank" rel="noopener noreferrer">WhatsApp</a></>}</div>}
              <div className="small mut">{t('Signed up', 'سجّل')} {cairo(r.created_at, lang)}</div>
              <RequestGuide kind={['prep', 'school'].includes(r.universities?.kind) ? r.universities.kind : 'uni'} />
              {['prep', 'school'].includes(r.universities?.kind) && (
                <ActForm action={setParentEmail} submit={t('Save parent e-mail', 'حفظ بريد ولي الأمر')}>
                  <input type="hidden" name="id" value={r.id} />
                  <input name="parent_email" type="email" maxLength={200} defaultValue={r.parent_email || ''} dir="ltr" placeholder="parent@example.com" aria-label={t('Parent e-mail', 'بريد ولي الأمر')} />
                </ActForm>
              )}
            </div>
            {(
              <span style={{ display: 'flex', gap: 6 }}>
                {canDecide && <form action={decideSignup}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="approved" /><button className="btn sm">{t('Approve', 'موافقة')}</button></form>}
                {canDecide && show === 'pending' && <form action={decideSignup}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="to" value="rejected" /><button className="btn sm ghost">{t('Decline', 'رفض')}</button></form>}
              </span>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
