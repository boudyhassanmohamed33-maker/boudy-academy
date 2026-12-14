import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { trackName, sortTracks } from '@/lib/tracks';
import { cairo, fmtEGP } from '@/lib/util';
import { togglePromo, deletePromo, addPromoPeople } from '@/app/actions/promos';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import PromoForm from './PromoForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Promo codes' };

// Promo codes: shown to chosen people, or to a number of random new students at sign-up.
// The student types the code on their dashboard, then sends a screenshot to the academy's WhatsApp.
export default async function Promos() {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const [{ data: subs }, { data: codes }, { data: offers }] = await Promise.all([
    sb.from('subjects').select('id, name, universities(name, short, kind, position)').order('name').limit(500),
    sb.from('promo_codes').select('id, code, subject_id, discount_kind, discount, target, people, random_left, chance, active, expires_at, note, created_at, subjects(name)').order('created_at', { ascending: false }).limit(200),
    sb.from('promo_offers').select('promo_id, student_id, offered_at, redeemed_at, profiles(full_name, student_code)').order('offered_at', { ascending: false }).limit(3000),
  ]);
  const courses = sortTracks((subs || []).map((s) => ({ ...s.universities, c: { id: s.id, name: s.name, uni: s.universities ? (s.universities.short || trackName(s.universities, t)) : '' } }))).map((x) => x.c);
  const by = {};
  (offers || []).forEach((o) => { (by[o.promo_id] ||= []).push(o); });
  const now = Date.now();
  const off = (c) => (c.discount_kind === 'percent' ? `${Number(c.discount)}%` : fmtEGP(c.discount, lang));
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('Promo codes', 'أكواد الخصم')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('The student sees the code on their dashboard with a fire effect, types it in, and is asked to send a screenshot to the academy\'s WhatsApp. You then open the course at the discounted price as usual.', 'يرى الطالب الكود في الصفحة الرئيسية مع تأثير النار، ثم يكتبه، ويُطلب منه إرسال صورة الشاشة إلى واتساب الأكاديمية. بعدها تفتح له الكورس بالسعر بعد الخصم كالمعتاد.')}</p>
      <PromoForm courses={courses} />
      <h3 style={{ marginTop: 22 }}>{t('Codes', 'الأكواد')} <span className="mut small">({(codes || []).length})</span></h3>
      {!codes?.length && <p className="panel mut">{t('No codes yet.', 'لا توجد أكواد بعد.')}</p>}
      <div style={{ display: 'grid', gap: 10 }}>
        {(codes || []).map((c) => {
          const list = by[c.id] || [];
          const used = list.filter((o) => o.redeemed_at);
          const ended = c.expires_at && new Date(c.expires_at).getTime() <= now;
          return (
            <div className="panel" key={c.id} style={{ opacity: c.active && !ended ? 1 : 0.7 }}>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <b dir="ltr" style={{ fontSize: '1.15em', letterSpacing: 1 }}>{c.code}</b>{' '}
                  <span className="tag ok">{t('Discount', 'خصم')} {off(c)}</span>{' '}
                  <span className="mut small">{c.subjects?.name || t('Any course', 'أي كورس')}</span>{' '}
                  {!c.active ? <span className="tag bad">{t('Stopped', 'موقوف')}</span> : ended ? <span className="tag bad">{t('Ended', 'منتهٍ')}</span> : <span className="tag or">{t('Active', 'نشط')}</span>}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <form action={togglePromo}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={c.active ? '0' : '1'} />
                    <button className="btn sm ghost">{c.active ? t('Stop', 'إيقاف') : t('Restart', 'إعادة التشغيل')}</button></form>
                  <form action={deletePromo}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg={t('Delete this code? Students who got it will no longer see it.', 'حذف هذا الكود؟ لن يظهر بعد ذلك للطلاب الذين حصلوا عليه.')} /></form>
                </div>
              </div>
              <p className="small mut" style={{ margin: '6px 0' }}>
                {c.target === 'people'
                  ? t(`For ${c.people?.length || 0} chosen people`, `لعدد ${c.people?.length || 0} من الأشخاص المحددين`)
                  : t(`Random new students · ${c.random_left} left · ${c.chance}% chance at each sign-up`, `طلاب جدد عشوائيًا · متبقٍ ${c.random_left} · فرصة ${c.chance}٪ عند كل تسجيل`)}
                {' · '}{t('Shown to', 'ظهر لـ')} {list.length} · {t('Used by', 'استخدمه')} {used.length}
                {c.expires_at ? <> · {t('Ends', 'ينتهي')} {cairo(c.expires_at, lang)}</> : null}
                {c.note ? <> · {c.note}</> : null}
              </p>
              {list.length > 0 && (
                <details><summary className="small">{t('Students', 'الطلاب')}</summary>
                  <div className="small" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {list.slice(0, 200).map((o) => (
                      <Link key={o.student_id} href={`/staff/students/${o.student_id}`} className={`tag ${o.redeemed_at ? 'ok' : ''}`}>
                        {o.profiles?.full_name || t('Student', 'طالب')}{o.profiles?.student_code ? ` · ${o.profiles.student_code}` : ''}{o.redeemed_at ? ` ✓` : ''}
                      </Link>
                    ))}
                  </div>
                </details>
              )}
              {c.target === 'people' && (
                <details><summary className="small">{t('Add people', 'إضافة أشخاص')}</summary>
                  <ActForm action={addPromoPeople} submit={t('Add', 'إضافة')}>
                    <input type="hidden" name="id" value={c.id} />
                    <textarea name="people" rows={3} dir="ltr" placeholder={'name@gmail.com\n01012345678'} />
                  </ActForm>
                  {c.people?.length ? <p className="small mut" dir="ltr" style={{ wordBreak: 'break-all' }}>{c.people.join(' · ')}</p> : null}
                </details>
              )}
            </div>
          );
        })}
      </div>
    </div></div>
  );
}
