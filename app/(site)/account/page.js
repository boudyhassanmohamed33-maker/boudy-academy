import Link from 'next/link';
import { packageText } from '@/lib/tracks';
import { requireStudent } from '@/lib/auth';
import { fmtEGP, cairoDate } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import { missingDetails } from '@/lib/profile';
import PhotoPicker from '@/components/PhotoPicker';
import ProfileForm from './ProfileForm';
import { isMust } from '@/lib/tracks';
import PushSetup from '@/components/PushSetup';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile' };

export default async function Account() {
  const { sb, user, profile } = await requireStudent();
  const paid = paymentsEnabled();
  const { lang, t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const [{ data: uni }, { data: subs }, { data: pays }, { data: fees }, { data: mine0 }] = await Promise.all([
    profile.university_id ? sb.from('universities').select('name, short, kind').eq('id', profile.university_id).single() : { data: null },
    paid ? sb.from('subscriptions').select('id, plan, starts_at, ends_at, subjects(id, name)').eq('student_id', user.id).order('ends_at', { ascending: false }) : { data: [] },
    paid ? sb.from('payments').select('id, amount, plan, status, created_at, subjects(name)').eq('student_id', user.id).order('created_at', { ascending: false }).limit(20) : { data: [] },
    // round 32: what the academy marked as received from this student, and what is still owed per course
    profile.role === 'student' ? sb.from('student_course_payments').select('subject_id, total, paid, subjects(name)').eq('student_id', user.id) : { data: [] },
    profile.role === 'student' ? sb.rpc('my_payments') : { data: [] },
  ]);
  const myPays = Array.isArray(mine0) ? mine0 : [];
  const school = uni?.kind === 'school' || uni?.kind === 'prep';
  const student = profile.role === 'student';
  const mustUni = student && uni?.kind === 'uni' && isMust(uni);
  const missing = missingDetails(profile, school, lang, mustUni);
  const now = new Date();
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <span className="eyebrow">{t('My profile', 'ملفي الشخصي')}</span>
      <h2>{profile.full_name || t('Profile', 'الملف الشخصي')}</h2>
      <PushSetup />
      {missing.length > 0 && <p className="panel todo small" style={{ marginBottom: 18 }}>{t('Please complete: ', 'برجاء استكمال: ')}{missing.join(t(', ', '، '))}.</p>}
      <div className="card" style={{ marginBottom: 20 }}>
        <PhotoPicker lang={lang} userId={user.id} path={profile.avatar_path} name={profile.full_name} />
        <ProfileForm lang={lang} p={profile} school={school} student={student} mustUni={mustUni} />
      </div>
      <div className="card">
        <div className="lrow"><span>{t('Track', 'المسار')}</span><span><b>{uni ? packageText(profile, uni, t) : t('Not selected', 'لم يتم الاختيار')}</b>{student && (!uni || uni.kind === 'uni') && <> · <Link href="/universities">{t('Change', 'تغيير')}</Link></>}</span></div>
        <div className="lrow" style={{ borderBottom: 0 }}><span>{t('Password', 'كلمة المرور')}</span><Link href="/account/password">{t('Change password', 'تغيير كلمة المرور')}</Link></div>
      </div>
      {student && ((fees || []).length > 0 || myPays.length > 0) && (
        <div className="card" id="payments" style={{ marginTop: 20 }}>
          <h3 style={{ marginTop: 0 }}>{t('My payments', 'مدفوعاتي')}</h3>
          {(fees || []).map((f) => {
            const left = Math.max(0, Number(f.total) - Number(f.paid));
            return (
              <div className="lrow" key={f.subject_id}>
                <span><b>{f.subjects?.name}</b></span>
                <span>{t('Paid', 'دفعت')} <b>{fmtEGP(f.paid, lang)}</b>{Number(f.total) > 0 && <> {t('of', 'من')} {fmtEGP(f.total, lang)}</>}
                  {' · '}{left > 0 ? <span className="tag or">{t('Still owed', 'المتبقي')} {fmtEGP(left, lang)}</span> : <span className="tag ok">{t('Paid in full', 'تم السداد بالكامل')}</span>}</span>
              </div>
            );
          })}
          {myPays.length > 0 && (
            <details style={{ marginTop: 8 }}><summary className="small">{t('Payments received', 'المبالغ المستلمة')}</summary>
              {myPays.map((x, i) => (
                <div className="lrow small" key={i}><span>{x.title || x.course}</span><span><b>{fmtEGP(x.amount, lang)}</b> · {cairoDate(x.paid_at, lang)}</span></div>
              ))}
            </details>
          )}
        </div>
      )}
      {paid && (
        <div className="card" style={{ marginTop: 20 }}>
          <h3>Subscriptions</h3>
          {!subs?.length && <p className="mut">No subscriptions yet.</p>}
          <div className="cards">
            {(subs || []).map((x) => (
              <div className="ci" key={x.id}>
                <Link href={`/subjects/${x.subjects?.id}`}><b>{x.subjects?.name}</b></Link>
                <span className={`tag ${new Date(x.ends_at) > now ? 'ok' : ''}`}>{x.plan === 'term' ? 'Term' : x.plan === 'month' ? 'Monthly' : 'Granted'} · until {cairoDate(x.ends_at)}</span>
              </div>
            ))}
          </div>
          <h3 style={{ marginTop: 20 }}>Payments</h3>
          <div className="cards">
            {(pays || []).map((p) => (
              <div className="ci" key={p.id}>
                <span>{p.subjects?.name} · {fmtEGP(p.amount)}</span>
                <span className={`tag ${p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : 'or'}`}>{p.status === 'paid' ? 'Paid' : p.status === 'failed' ? 'Failed' : 'Pending'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div></div>
  );
}
