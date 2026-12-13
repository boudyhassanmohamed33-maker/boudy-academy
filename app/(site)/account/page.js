import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { fmtEGP } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import NameForm from './NameForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'حسابي' };

export default async function Account() {
  const { sb, user, profile } = await requireStudent();
  const [{ data: uni }, { data: subs }, { data: pays }] = await Promise.all([
    profile.university_id ? sb.from('universities').select('name, kind').eq('id', profile.university_id).single() : { data: null },
    sb.from('subscriptions').select('id, plan, starts_at, ends_at, subjects(id, name)').eq('student_id', user.id).order('ends_at', { ascending: false }),
    sb.from('payments').select('id, amount, plan, status, created_at, subjects(name)').eq('student_id', user.id).order('created_at', { ascending: false }).limit(20),
  ]);
  const now = new Date();
  const paid = paymentsEnabled();
  return (
    <div className="band"><div className="wrap two">
      <div className="panel">
        <h2>حسابي</h2>
        <p className="mut">{profile.phone} · <span dir="ltr">{profile.email}</span></p>
        <NameForm name={profile.full_name} />
        <p style={{ marginTop: 14 }}>{uni?.kind === 'school' ? 'المرحلة' : 'الجامعة'}: <b>{uni?.kind === 'school' ? 'ثانوية عامة' : uni?.name || 'مش محددة'}</b> · <Link href="/universities">غيّر</Link></p>
        <p><Link href="/account/password">غيّر كلمة السر</Link></p>
      </div>
      {!paid ? (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>إزاي المواد بتتفتح لك</h3>
          <p>المدرس بيفتح لك المادة بإيميلك الأول، وبعدين بيفتح لك المحاضرات اللي جواها. ابعتله الإيميل ده بالظبط:</p>
          <p dir="ltr" style={{ fontWeight: 700 }}>{profile.email}</p>
        </div>
      ) : (
      <div>
        <h3>اشتراكاتي</h3>
        {!subs?.length && <p className="mut">مفيش اشتراكات لسه.</p>}
        <div className="cards">
          {(subs || []).map((x) => (
            <div className="ci" key={x.id}>
              <Link href={`/subjects/${x.subjects?.id}`}><b>{x.subjects?.name}</b></Link>
              <span className={`tag ${new Date(x.ends_at) > now ? 'ok' : ''}`}>{x.plan === 'term' ? 'ترم' : x.plan === 'month' ? 'شهر' : 'من المدرس'} · لحد {new Date(x.ends_at).toLocaleDateString('ar-EG')}</span>
            </div>
          ))}
        </div>
        <h3 style={{ marginTop: 20 }}>المدفوعات</h3>
        <div className="cards">
          {(pays || []).map((p) => (
            <div className="ci" key={p.id}>
              <span>{p.subjects?.name} · {fmtEGP(p.amount)}</span>
              <span className={`tag ${p.status === 'paid' ? 'ok' : p.status === 'failed' ? 'bad' : 'or'}`}>{p.status === 'paid' ? 'مدفوع' : p.status === 'failed' ? 'ما تمّش' : 'مستني'}</span>
            </div>
          ))}
        </div>
      </div>
      )}
    </div></div>
  );
}
