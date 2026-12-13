import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { fmtEGP } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';
import PriceTag from '@/components/PriceTag';
import { getT } from '@/lib/lang';
import CourseCard from '@/components/CourseCard';
import Icon from '@/components/Icon';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { firstWhatsApp, waLink, openCourseText } from '@/lib/support';
import { inPackage, packageText } from '@/lib/tracks';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Courses' };

export default async function Subjects() {
  const { sb, user, profile } = await requireStudent();
  if (!profile.university_id) redirect('/universities');
  const { lang, t } = await getT();
  const [{ data: uni }, { data: subs }, { data: mine }, { data: ovs }, whats] = await Promise.all([
    sb.from('universities').select('name, kind').eq('id', profile.university_id).single(),
    sb.from('subjects').select('id, university_id, faculty, level, name, name_en, code, color, cover_path, month_price, term_discount, discount_on, discount_price, lessons(id, free_preview)').eq('university_id', profile.university_id).eq('published', true).order('name'),
    sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', user.id).gte('ends_at', new Date().toISOString()),
    supabaseAdmin().from('access_overrides').select('subject_id, state').eq('student_id', user.id).is('lesson_id', null),
    firstWhatsApp(sb),
  ]);
  const paid = paymentsEnabled();
  const mineOnly = (subs || []).filter((s) => inPackage(s, profile));
  const active = new Set((mine || []).map((m) => m.subject_id));
  const ovOf = Object.fromEntries((ovs || []).map((o) => [o.subject_id, o.state]));
  // same rule as the course page: open by the admin, or an active subscription, and not locked
  const isOpen = (s) => !profile.blocked && ovOf[s.id] !== 'locked' && (ovOf[s.id] === 'open' || ovOf[s.id] === 'all' || active.has(s.id));
  // a course the student can't open goes straight to support on WhatsApp, with the course and the student code.
  // While no WhatsApp number is set (or the course has free lessons to look at), it opens the course page as before.
  // the courses that are open for the student come first, then the locked ones (same order inside each)
  const opened = (s) => paid ? active.has(s.id) : isOpen(s);
  const openList = mineOnly.filter(opened);
  const lockedList = mineOnly.filter((s) => !opened(s));
  const lockedHref = (s) => (whats && !s.lessons?.some((l) => l.free_preview)
    ? waLink(whats, openCourseText(lang, s.name, profile.student_code)) : null);
  return (
    <div className="band">
      <div className="wrap">
        <div className="sechead">
          <div><span className="eyebrow">{uni?.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : uni?.kind === 'prep' ? t('3rd Preparatory', 'الثالث الإعدادي') : t('Universities', 'الجامعات')}</span><h2>{t('My courses', 'كورساتي')}</h2><span className="mut small">{packageText(profile, uni, t)}</span></div>
          {(uni?.kind === 'uni' || !uni) && <Link className="btn sm ghost" href="/universities">{t('Change university', 'تغيير الجامعة')}</Link>}
        </div>
        <p className="tagline">{t('Reviews that cover the whole exam', 'مراجعات مبيخرجش عنها الامتحان')}</p>
        {!mineOnly.length && <p className="panel">{t('No courses have been published yet.', 'لم تُنشر أي كورسات بعد.')}</p>}
        {[openList, lockedList].map((list, gi) => !!list.length && (
          <div key={gi} className={`mycgroup ${gi ? 'locked' : 'open'}`}>
            {openList.length > 0 && lockedList.length > 0 && (
              <h3 className="mychead">{gi
                ? <><span className="tag lockred">🔒</span> {t('Other courses', 'كورسات أخرى')}</>
                : <><span className="tag openok">✓</span> {t('Your open courses', 'الكورسات المفتوحة لك')}</>}</h3>
            )}
            <div className="cgrid" style={{ marginTop: 18 }}>
              {list.map((s) => {
                const open = paid || isOpen(s);
                const wa = open ? null : lockedHref(s);
                return (
                <CourseCard key={s.id} s={s} href={wa || `/subjects/${s.id}`} external={!!wa}
                  badge={paid ? (active.has(s.id) ? <span className="cprice ok">{t('Subscribed', 'مشترك')}</span> : <span className="cprice">{fmtEGP(s.month_price, lang)} {t('/ month', '/ شهر')}</span>) : <PriceTag s={s} lang={lang} className="cprice" />}>
                  {open && <span><Icon n="play" /> {s.lessons?.length || 0} {t('lessons', 'درس')}</span>}
                  {open ? <span className="tag openok">{t('Open', 'مفتوح')}</span> : <span className="tag lockred">🔒 {t('Locked', 'مغلق')}</span>}
                  {paid && s.term_discount > 0 && !active.has(s.id) && <span className="tag">{t('Term discount', 'خصم الترم')} {s.term_discount}%</span>}
                  <span className="cgo">{wa ? t('Ask support on WhatsApp to open it', 'اطلب فتحه من الدعم على واتساب') : t('Open course', 'افتح الكورس')} <Icon n="arrow" className="i flipx" /></span>
                </CourseCard>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
