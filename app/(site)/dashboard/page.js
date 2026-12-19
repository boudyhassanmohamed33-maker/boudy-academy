import Link from 'next/link';
import { packageText } from '@/lib/tracks';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { isStaff, isSales } from '@/lib/roles';
import { initials, cairo } from '@/lib/util';
import { missingDetails } from '@/lib/profile';
import { isMust } from '@/lib/tracks';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import PushSetup from '@/components/PushSetup';
import PromoCard from '@/components/PromoCard';
import { firstWhatsApp } from '@/lib/support';
import { lateCheck } from '@/lib/late';
import { cookies } from 'next/headers';
import WelcomeFx from '@/components/WelcomeFx';
import { signMany } from '@/lib/media';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboard' };

// The student's home after signing in: their courses, their chats and what is left to fill in on their profile.
export default async function Dashboard() {
  const { sb, user, profile } = await requireStudent();
  if (isStaff(profile)) redirect('/staff');
  if (isSales(profile)) redirect('/sales');
  if (!profile.university_id) redirect('/universities');
  // a lesson deadline passed: warning, parent e-mail, then on hold (the database decides; one small query)
  if (await lateCheck(sb, user.id)) redirect('/on-hold');
  const { lang, t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const now = new Date().toISOString();
  const [{ data: uni }, { data: ovs }, { data: subsc }, { data: chats }, { data: un }, { data: promos0 }, { data: prizes0 }] = await Promise.all([
    sb.from('universities').select('name, short, kind').eq('id', profile.university_id).single(),
    sb.from('access_overrides').select('subject_id, state').eq('student_id', user.id).is('lesson_id', null),
    sb.from('subscriptions').select('subject_id').eq('student_id', user.id).lte('starts_at', now).gte('ends_at', now),
    sb.from('chats').select('id, title, status, waiting_since, last_message_at, subjects(name)').eq('student_id', user.id).order('last_message_at', { ascending: false }).limit(5),
    sb.rpc('my_unread'),
    sb.rpc('my_promos'),
    sb.rpc('quest_prize_list'),
  ]);
  const prizes = Array.isArray(prizes0) ? prizes0 : [];
  // round 32: the prize picture shows with its name (a prize without a picture shows the trophy)
  const prizePic = prizes[0]?.image ? (await signMany('quest-media', [prizes[0].image], 900))[prizes[0].image] || '' : '';
  const promos = (Array.isArray(promos0) ? promos0 : []).filter((p) => p?.usable && !p.done).slice(0, 3);
  const wa = promos.length ? await firstWhatsApp(sb).catch(() => null) : null;
  const u = (Array.isArray(un) ? un[0] : un) || {};
  const unread = (Number(u.academy) || 0) + (Number(u.replies) || 0);
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => o.subject_id));
  const ids = [...new Set([...(ovs || []).filter((o) => o.state === 'open' || o.state === 'all').map((o) => o.subject_id), ...(subsc || []).map((s) => s.subject_id)])].filter((id) => !locked.has(id));
  const { data: mine } = ids.length ? await sb.from('subjects').select('id, name, name_en, code, color, lessons(count)').in('id', ids).order('name') : { data: [] };
  const school = uni?.kind === 'school' || uni?.kind === 'prep';
  const missing = missingDetails(profile, school, lang, uni?.kind === 'uni' && isMust(uni));
  const openChats = (chats || []).filter((c) => c.status === 'open').length;
  const first = (profile.full_name || '').trim().split(/\s+/)[0];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(new Date()));
  const greet = hour < 12 ? t('Good morning', 'صباح الخير') : hour < 18 ? t('Good afternoon', 'مساء الخير') : t('Good evening', 'مساء الخير');
  const hi = profile.role === 'student' && (await cookies()).get('ba-hi')?.value === '1';
  return (
    <>
      {hi && <WelcomeFx name={first || ''} />}
      <section className="welcome">
        <div className="eyebrow2">{greet}</div>
        <h1>{t('Welcome back', 'أهلًا بعودتك')}{first ? <>{t(', ', '، ')}<em>{first}</em></> : ''}</h1>
        <p>{packageText(profile, uni, t)}</p>
        <p className="tagline">{t('Reviews that cover the whole exam', 'مراجعات مبيخرجش عنها الامتحان')}</p>
        <div className="rule" />
      </section>
      <PushSetup compact />
      <Link className="funlink" href="/fun">🔥 {t('Streaks & prizes: answer the games in your lessons and win prizes', 'الاستريكات والجوائز: أجب على الألعاب في دروسك واكسب الجوائز')} <Icon n="arrow" className="i flipx" /></Link>
      {prizes.length > 0 && (
        <Link className="funlink qfunlink" href="/quest">{prizePic ? <img src={prizePic} alt="" className="qfunpic" /> : '🏆'} {t('BoUdy Quest prizes', 'جوائز تحدّي BoUdy')}: <span dir="auto">{prizes[0].title}</span>
          {prizes.length > 1 ? t(` and ${prizes.length - 1} more`, prizes.length === 2 ? ' وجائزة أخرى' : ` وجوائز أخرى (${prizes.length - 1})`) : ''} <Icon n="arrow" className="i flipx" /></Link>
      )}
      {promos.length > 0 && <div className="promolist">{promos.map((p) => <PromoCard key={p.promo_id} p={p} wa={wa} code={profile.student_code} />)}</div>}
      {uni?.kind === 'uni' && (!profile.faculty || !profile.study_year) && (
        <p className="panel">{t('Choose your faculty and year so you see the right courses.', 'اختر كليتك وفرقتك لتظهر لك الكورسات المناسبة.')} <Link href="/universities?t=year">{t('Choose now', 'اختر الآن')}</Link></p>
      )}
      {uni?.kind === 'school' && !profile.study_year && (
        <p className="panel">{t('Choose your grade so you see the right courses.', 'اختر صفك الدراسي لتظهر لك الكورسات المناسبة.')} <Link href="/universities">{t('Choose now', 'اختر الآن')}</Link></p>
      )}
      <div className="bigcards">
        <Link className="bigcard c1" href="/subjects">
          <div className="art"><Icon n="book" /></div>
          <h3>{t('Browse courses', 'تصفح الكورسات')}</h3>
          <Ar>تصفح المواد المتاحة لك</Ar>
          <span className="go">{t('Explore courses', 'استعرض الكورسات')} <Icon n="arrow" className="i flipx" /></span>
        </Link>
        <Link className="bigcard c2" href={mine?.length ? `/subjects/${mine[0].id}` : '/subjects'}>
          <span className="num">{mine?.length || 0}</span>
          <div className="art"><Icon n="play" /></div>
          <h3>{t('My courses', 'كورساتي')}</h3>
          <Ar>تابع المحاضرات المتاحة لك</Ar>
          <span className="go">{t('Continue learning', 'تابع المذاكرة')} <Icon n="arrow" className="i flipx" /></span>
        </Link>
        <Link className={`bigcard c3 msgcard ${unread ? 'hasnew' : ''}`} href="/ask">
          {unread > 0 ? <span className="num new">{unread}</span> : openChats > 0 ? <span className="num">{openChats}</span> : null}
          <div className="art"><Icon n="chat" /></div>
          <h3>{t('Messages', 'الرسائل')}</h3>
          <Ar>اسأل الفريق، ورسائل الأكاديمية هنا</Ar>
          <span className="go">{unread ? t(`${unread} new ${unread === 1 ? 'message' : 'messages'}`, `${unread} رسالة جديدة`) : t('Ask the team', 'اسأل الفريق')} <Icon n="arrow" className="i flipx" /></span>
        </Link>
      </div>
      <div className="band" style={{ paddingTop: 8 }}>
        <div className="wrap" style={{ maxWidth: "none" }}>
          <div className="dgrid">
            <div className="card">
              <h3>{t('My courses', 'كورساتي')} <Link href="/subjects">{t('All courses ›', 'كل الكورسات ‹')}</Link></h3>
              {!mine?.length && <p className="mut" style={{ margin: 0 }}>{t('No courses are open to you yet.', 'لم يُفتح لك أي كورس بعد.')}</p>}
              {(mine || []).map((s) => (
                <Link className="mini" key={s.id} href={`/subjects/${s.id}`}>
                  <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
                  <span><b>{s.name}</b><small>{s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}</small></span>
                </Link>
              ))}
            </div>
            <div className="stack">
              {missing.length > 0 && (
                <div className="card todo">
                  <h3 style={{ marginBottom: 6 }}>{t('Complete your profile', 'أكمل ملفك الشخصي')}</h3>
                  <p className="small" style={{ margin: '0 0 12px' }}>{missing.join(t(', ', '، '))}</p>
                  <Link className="btn sm" href="/account">{t('Complete profile', 'إكمال الملف')}</Link>
                </div>
              )}
              <div className="card">
                <h3>{t('Recent chats', 'آخر المحادثات')} <Link href="/ask">{t('All ›', 'الكل ‹')}</Link></h3>
                {!chats?.length && <p className="mut" style={{ margin: 0 }}>{t('No chats yet.', 'لا توجد محادثات بعد.')}</p>}
                {(chats || []).map((c) => (
                  <Link className="mini" key={c.id} href={`/ask/${c.id}`}>
                    <span style={{ flex: 1 }}><b>{c.title}</b><small>{c.subjects?.name} · {cairo(c.last_message_at, lang)}</small></span>
                    {c.status !== 'open' ? <span className="tag">{t('Closed', 'مغلقة')}</span> : c.waiting_since ? <span className="tag or">{t('Awaiting', 'بانتظار الرد')}</span> : <span className="tag ok">{t('Answered', 'تم الرد')}</span>}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
