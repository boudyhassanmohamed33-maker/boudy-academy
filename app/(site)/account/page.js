import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { fmtEGP, cairoDate } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import { missingDetails } from '@/lib/profile';
import PhotoPicker from '@/components/PhotoPicker';
import ProfileForm from './ProfileForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Profile' };

export default async function Account() {
  const { sb, user, profile } = await requireStudent();
  const paid = paymentsEnabled();
  const [{ data: uni }, { data: subs }, { data: pays }] = await Promise.all([
    profile.university_id ? sb.from('universities').select('name, kind').eq('id', profile.university_id).single() : { data: null },
    paid ? sb.from('subscriptions').select('id, plan, starts_at, ends_at, subjects(id, name)').eq('student_id', user.id).order('ends_at', { ascending: false }) : { data: [] },
    paid ? sb.from('payments').select('id, amount, plan, status, created_at, subjects(name)').eq('student_id', user.id).order('created_at', { ascending: false }).limit(20) : { data: [] },
  ]);
  const school = uni?.kind === 'school';
  const student = profile.role === 'student';
  const missing = missingDetails(profile, school);
  const now = new Date();
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <span className="eyebrow">My profile</span>
      <h2>{profile.full_name || 'Profile'}</h2>
      {missing.length > 0 && <p className="panel todo small" style={{ marginBottom: 18 }}>Please complete: {missing.join(', ')}.</p>}
      <div className="card" style={{ marginBottom: 20 }}>
        <PhotoPicker userId={user.id} path={profile.avatar_path} name={profile.full_name} />
        <ProfileForm p={profile} school={school} student={student} />
      </div>
      <div className="card">
        <div className="lrow"><span>Track</span><span><b>{school ? 'Thanaweya Amma' : uni?.name || 'Not selected'}</b>{student && <> · <Link href="/universities">Change</Link></>}</span></div>
        <div className="lrow" style={{ borderBottom: 0 }}><span>Password</span><Link href="/account/password">Change password</Link></div>
      </div>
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
