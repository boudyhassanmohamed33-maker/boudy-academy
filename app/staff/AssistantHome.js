import Link from 'next/link';
import Icon from '@/components/Icon';
import { Wm } from '@/components/Marks';
import AlertsPanel from '@/components/AlertsPanel';
import PushSetup from '@/components/PushSetup';
import AutoRefresh from '@/components/AutoRefresh';
import { sortTracks, trackName } from '@/lib/tracks';
import { dayName, clock, cairoNow, onDuty, nextShift, hoursText, validShifts } from '@/lib/shifts';

const TIC = {
  uni: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10 12 3l10 7Z" /></svg>,
  school: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></svg>,
  prep: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 21V5M8 7h7" /></svg>,
};

// The science assistant's home: the academy's tracks, how many students wait for a reply, and his hours.
// He sees nothing else of the site (courses, students, numbers stay with the teachers and the admin).
export default async function AssistantHome({ sb, user, profile, t }) {
  const [{ count: waiting }, { data: unis }, { data: shifts }] = await Promise.all([
    // only the chats he may answer now are visible to him (database rule)
    sb.from('chats').select('id', { count: 'exact', head: true }).eq('status', 'open').not('waiting_since', 'is', null),
    sb.from('universities').select('id, name, short, kind, position'),
    sb.from('staff_shifts').select('dow, start_min, end_min').eq('staff_id', user.id).order('dow').order('start_min'),
  ]);
  const now = cairoNow();
  const duty = onDuty(shifts, now);
  const today = validShifts(shifts).filter((s) => s.dow === now.dow);
  const next = !duty ? nextShift(shifts, now) : null;
  const first = profile.full_name?.split(' ')[0];
  const tracks = sortTracks(unis || []);
  return (
    <>
      <section className="band lhero wz ahero">
        <Wm style={{ color: '#fff', opacity: 0.06, width: 'min(620px,80vw)', aspectRatio: '377/340', insetInlineEnd: -120, bottom: -140, transform: 'rotate(-12deg)' }} />
        <div className="wrap">
          <span className="eyebrow">BoUdy Academy</span>
          <h1>{t('Welcome', 'أهلًا')}{first ? <>{t(', ', ' ')}<em>{first}</em></> : ''}</h1>
          <p className="htag">{t('Revisions the exam never goes beyond', 'مراجعات مبيخرجش عنها الامتحان')}</p>
          <div className="ashift">
            {duty ? <span className="tag openok">{t('On duty now', 'في مواعيد عملك الآن')}</span> : <span className="tag">{t('Outside your working hours', 'خارج مواعيد عملك')}</span>}
            {!validShifts(shifts).length ? <span>{t('No hours set: you can answer at any time.', 'لا توجد مواعيد محددة: يمكنك الرد في أي وقت.')}</span>
              : today.length ? <span>{t('Today:', 'اليوم:')} {today.map((s) => <b key={s.start_min} dir="ltr" style={{ marginInlineStart: 6 }}>{clock(s.start_min)} – {clock(s.end_min)}</b>)}</span>
              : <span>{t('No hours today.', 'لا مواعيد اليوم.')}</span>}
            {next && <span>{t('Next:', 'القادم:')} <b>{dayName(next.dow, t)}</b> <b dir="ltr">{clock(next.start_min)} – {clock(next.end_min)}</b> ({hoursText(next.end_min - next.start_min, t)})</span>}
          </div>
          <div className="acts">
            <Link className="btn big" href="/staff/chats">
              <Icon n="chat" /> {waiting ? t(`${waiting} waiting for a reply`, `${waiting} بانتظار الرد`) : t('Student messages', 'رسائل الطلاب')}
            </Link>
          </div>
          {!duty && <p className="small" style={{ opacity: 0.85, marginTop: 10 }}>{t('Student messages show here during your working hours only.', 'رسائل الطلاب تظهر لك في مواعيد عملك فقط.')}</p>}
        </div>
      </section>

      <section className="band" style={{ background: 'var(--soft)' }}>
        <div className="wrap">
          <span className="eyebrow">{t('Our tracks', 'مساراتنا')}</span>
          <h2>{t('One academy, every stage', 'أكاديمية واحدة لكل المراحل')}</h2>
          <div className="trackcards">
            {tracks.map((u, i) => (
              <div key={u.id} className={`tcard still${i % 2 ? '' : ' alt'}`}>
                <span className="tic">{TIC[u.kind] || TIC.uni}</span>
                <h3>{trackName(u, t)}</h3>
                <p>{u.kind === 'school' ? t('1st, 2nd and 3rd secondary', 'الأول والثاني والثالث الثانوي')
                  : u.kind === 'prep' ? t('3rd preparatory', 'الثالث الإعدادي')
                  : u.short && u.short !== u.name ? u.short : t('University courses', 'مواد الجامعة')}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="band" style={{ paddingTop: 8 }}><div className="wrap">
        <PushSetup />
        <AlertsPanel />
      </div></div>
      <AutoRefresh seconds={60} />
    </>
  );
}
