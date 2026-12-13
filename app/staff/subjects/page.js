import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { paymentsEnabled } from '@/lib/site';
import { fmtEGP, termPrice, initials } from '@/lib/util';

const OK = { new: 'اتضافت المادة ✓ دلوقتي ضيف أول حصة.', edit: 'اتحفظ التعديل ✓' };

export default async function StaffSubjects({ searchParams }) {
  const { sb, user, profile } = await requireTeacher();
  const sp = await searchParams;
  let q = sb.from('subjects').select('*, universities(name, kind), lessons(count)').order('created_at', { ascending: false });
  q = await scopeSubjects(q, sb, user, profile);
  const { data: subs } = await q;
  const paid = paymentsEnabled();
  const admin = profile.role === 'admin';
  return (
    <div className="band"><div className="wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <h2 style={{ margin: 0 }}>{admin ? 'المواد' : 'موادي'}</h2>
        {admin && <Link className="btn" href="/staff/subjects/new">➕ مادة جديدة</Link>}
      </div>
      {OK[sp?.ok] && <p className="okmsg">{OK[sp.ok]}</p>}
      {!subs?.length ? (
        <div className="empty" style={{ marginTop: 18 }}><div className="em">📚</div><h3>لسه مفيش مواد</h3>{admin ? <Link className="btn big" href="/staff/subjects/new">➕ ضيف أول مادة</Link> : <p className="mut">المدير هو اللي بيحدد إنت نازل في أنهي مادة.</p>}</div>
      ) : (
        <div className="grid" style={{ marginTop: 18 }}>
          {subs.map((s) => (
            <div className="sub" key={s.id}>
              <i className="wmk mk" aria-hidden="true" />
              <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
              <h3 style={{ margin: 0 }}>{s.name}</h3>
              <span className="small mut">{s.universities?.kind === 'school' ? 'ثانوية عامة' : s.universities?.name}{s.published ? '' : ' · مخفية عن الطلبة'}</span>
              <span className="meta"><span>{s.lessons?.[0]?.count || 0} حصة</span>{paid ? <><span className="tag or">{fmtEGP(s.month_price)} / شهر</span><span className="tag">الترم {fmtEGP(termPrice(s))}</span></> : Number(s.month_price) > 0 && <span className="tag">سعر الكورس {fmtEGP(s.month_price)}</span>}</span>
              <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                <Link className="btn sm" href={`/staff/lesson/new?subject=${s.id}`}>➕ حصة</Link>
                <Link className="btn sm dark" href={`/staff/subjects/${s.id}`}>المحتوى والطلبة</Link>
                {admin && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/subjects/${s.id}/edit`}>{paid ? 'السعر والتفاصيل' : 'التفاصيل'}</Link>}
              </span>
            </div>
          ))}
        </div>
      )}
    </div></div>
  );
}
