import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { fmtEGP, initials } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import PriceTag from '@/components/PriceTag';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Courses' };

export default async function Subjects() {
  const { sb, user, profile } = await requireStudent();
  if (!profile.university_id) redirect('/universities');
  const { lang, t } = await getT();
  const [{ data: uni }, { data: subs }, { data: mine }] = await Promise.all([
    sb.from('universities').select('name, kind').eq('id', profile.university_id).single(),
    sb.from('subjects').select('id, name, name_en, code, color, month_price, term_discount, discount_on, discount_price, lessons(count)').eq('university_id', profile.university_id).eq('published', true).order('name'),
    sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', user.id).gte('ends_at', new Date().toISOString()),
  ]);
  const paid = paymentsEnabled();
  const active = new Set((mine || []).map((m) => m.subject_id));
  return (
    <div className="band">
      <div className="wrap">
        <div className="sechead">
          <div><span className="eyebrow">{uni?.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : t('Universities', 'الجامعات')}</span><h2>{uni?.kind === 'school' ? t('Thanaweya Amma courses', 'كورسات الثانوية العامة') : uni?.name || t('Courses', 'الكورسات')}</h2></div>
          <Link className="btn sm ghost" href="/universities">{t('Change track', 'تغيير المسار')}</Link>
        </div>
        {!subs?.length && <p className="panel">{t('No courses have been published yet.', 'لم تُنشر أي كورسات بعد.')}</p>}
        <div className="grid" style={{ marginTop: 18 }}>
          {(subs || []).map((s) => (
            <Link key={s.id} href={`/subjects/${s.id}`} className="sub">
              <i className="wmk mk" aria-hidden="true" />
              <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
              <h3 style={{ margin: 0 }}>{s.name}</h3>
              {s.name_en && <span className="en">{s.name_en}</span>}
              <span className="meta">
                <span>{s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}</span>
                {paid ? (active.has(s.id) ? <span className="tag ok">{t('Subscribed', 'مشترك')}</span> : <span className="tag or">{fmtEGP(s.month_price, lang)} {t('/ month', '/ شهر')}</span>) : <PriceTag s={s} lang={lang} />}
                {paid && s.term_discount > 0 && !active.has(s.id) && <span className="tag">{t('Term discount', 'خصم الترم')} {s.term_discount}%</span>}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
