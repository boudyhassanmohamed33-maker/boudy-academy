import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { Wm } from '@/components/Marks';
import { fmtEGP, initials } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'موادي' };

export default async function Subjects() {
  const { sb, user, profile } = await requireStudent();
  if (!profile.university_id) redirect('/universities');
  const [{ data: uni }, { data: subs }, { data: mine }] = await Promise.all([
    sb.from('universities').select('name, kind').eq('id', profile.university_id).single(),
    sb.from('subjects').select('id, name, name_en, code, color, month_price, term_discount, lessons(count)').eq('university_id', profile.university_id).eq('published', true).order('name'),
    sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', user.id).gte('ends_at', new Date().toISOString()),
  ]);
  const paid = paymentsEnabled();
  const active = new Set((mine || []).map((m) => m.subject_id));
  return (
    <div className="band wz">
      <Wm kind="tile" style={{ color: 'var(--ink)', opacity: 0.035 }} />
      <div className="wrap">
        <h2>{uni?.kind === 'school' ? 'مواد ثانوية عامة' : `مواد ${uni?.name || ''}`}</h2>
        <p className="mut">{paid ? 'اختار المادة اللي عايز تذاكرها. الحصص المجانية تتفرج عليها قبل ما تشترك. ' : 'اختار المادة اللي عايز تذاكرها. المدرس بيفتح لك المادة بإيميلك. '}<Link href="/universities">{uni?.kind === 'school' ? 'غيّر المرحلة' : 'غيّر الجامعة'}</Link></p>
        {!subs?.length && <p className="panel">{uni?.kind === 'school' ? 'لسه مفيش مواد ثانوية عامة منزّلة.' : 'لسه مفيش مواد منزّلة لجامعتك.'}</p>}
        <div className="grid">
          {(subs || []).map((s) => (
            <Link key={s.id} href={`/subjects/${s.id}`} className="sub">
              <i className="wmk mk" aria-hidden="true" />
              <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
              <h3 style={{ margin: 0 }}>{s.name}</h3>
              {s.name_en && <span className="en">{s.name_en}</span>}
              <span className="meta">
                <span>{s.lessons?.[0]?.count || 0} حصة</span>
                {paid ? (active.has(s.id) ? <span className="tag ok">مشترك</span> : <span className="tag or">{fmtEGP(s.month_price)} / شهر</span>) : Number(s.month_price) > 0 && <span className="tag">سعر الكورس {fmtEGP(s.month_price)}</span>}
                {paid && s.term_discount > 0 && !active.has(s.id) && <span className="tag">خصم الترم {s.term_discount}%</span>}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
