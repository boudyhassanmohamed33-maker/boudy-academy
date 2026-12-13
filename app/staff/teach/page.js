import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { myTeachingIds } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { initials, since } from '@/lib/util';
import { trackName, courseScope } from '@/lib/tracks';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import Avatar from '@/components/Avatar';
import ModeSwitch from '@/components/ModeSwitch';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'My teaching' };

const NONE = '00000000-0000-0000-0000-000000000000';

// The admin's "My teaching" home: like a teacher's, only his own courses, his students and their messages.
export default async function TeachHome() {
  const { sb, user, profile } = await requireStaff();
  if (profile.role !== 'admin') redirect('/staff');
  const { lang, t } = await getT();
  const ids = await myTeachingIds(sb, user);
  const in_ = ids.length ? ids : [NONE];
  const now = new Date().toISOString();
  const [{ data: subs }, { data: ovs }, { data: subsNow }, { data: hidden }, { data: waitingChats, count: waiting }] = await Promise.all([
    sb.from('subjects').select('id, name, name_en, code, color, published, faculty, level, universities(name, kind, position), lessons(count)').in('id', in_).order('name'),
    sb.from('access_overrides').select('student_id, subject_id, state').in('subject_id', in_).is('lesson_id', null).limit(20000),
    sb.from('subscriptions').select('student_id, subject_id').in('subject_id', in_).lte('starts_at', now).gte('ends_at', now).limit(20000),
    sb.from('profiles').select('id').eq('role', 'student').or('is_test.eq.true,blocked.eq.true,removed_at.not.is.null').limit(5000),
    sb.from('chats').select('id, title, waiting_since, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, avatar_path)', { count: 'exact' })
      .in('subject_id', in_).eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since', { ascending: true }).limit(5),
  ]);
  // a student counts in a course when it is open for them (by you or a subscription) and not locked
  const skip = new Set((hidden || []).map((p) => p.id));
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => `${o.student_id}:${o.subject_id}`));
  const per = {};
  const all = new Set();
  const put = (st, sid) => {
    if (skip.has(st) || locked.has(`${st}:${sid}`)) return;
    (per[sid] ??= new Set()).add(st);
    all.add(st);
  };
  for (const o of ovs || []) if (o.state !== 'locked') put(o.student_id, o.subject_id);
  for (const s of subsNow || []) put(s.student_id, s.subject_id);
  const first = profile.full_name?.split(' ')[0];
  const arr = <Icon n="arrow" className="i flipx" />;
  return (
    <>
      <section className="welcome">
        <div className="eyebrow2">{t('My teaching', 'شغلي')}</div>
        <h1>{t('Welcome back', 'مرحبًا بعودتك')}{first ? <>{t(', ', '، ')}<em>{first}</em></> : ''}</h1>
        <div className="rule" />
        <ModeSwitch mode="teach" lang={lang} className="inpage" />
      </section>
      <div className="bigcards teachcards">
        <Link className="bigcard c3" href="/staff/subjects?mine=1">
          <span className="num">{all.size}</span>
          <div className="art"><Icon n="users" /></div>
          <h3>{t('My students', 'طلابي')}</h3>
          <Ar>{`الطلاب المشتركين معاك في ${ids.length} كورس`}</Ar>
          <span className="go">{t('My courses', 'كورساتي')} {arr}</span>
        </Link>
        <Link className="bigcard c2" href="/staff/chats?mine=1">
          {waiting ? <span className="num">{waiting}</span> : null}
          <div className="art"><Icon n="chat" /></div>
          <h3>{t('My students\' messages', 'رسائل طلابي')}</h3>
          <Ar>{waiting ? 'في أسئلة مستنياك ترد عليها' : 'كل الأسئلة اترد عليها'}</Ar>
          <span className="go">{t('Open messages', 'فتح الرسائل')} {arr}</span>
        </Link>
        <Link className="bigcard c1" href="/staff/lesson/new">
          <div className="art"><Icon n="play" /></div>
          <h3>{t('New lesson', 'درس جديد')}</h3>
          <Ar>أضف محاضرة جديدة بالفيديو والملفات</Ar>
          <span className="go">{t('Add lesson', 'إضافة درس')} {arr}</span>
        </Link>
      </div>
      <div className="band" style={{ paddingTop: 8 }}><div className="wrap" style={{ maxWidth: 'none' }}>
        {!!waitingChats?.length && (
          <div className="panel" style={{ marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 8px' }}>{t('Waiting for your reply', 'مستنيين ردك')}</h3>
            <div className="chatlist">
              {waitingChats.map((c) => (
                <Link key={c.id} className="chatrow" href={`/staff/chats/${c.id}`}>
                  <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={40} />
                  <span className="body"><b>{c.student?.full_name || t('Student', 'طالب')}</b><span className="small mut" style={{ display: 'block' }}>{c.title} · {c.subjects?.name}</span></span>
                  <span className="small mut">{since(c.waiting_since, lang)}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
        <h3>{t('The courses I teach', 'الكورسات اللي بشرحها')}</h3>
        {!subs?.length ? (
          <div className="empty"><h3>{t('No courses of your own yet', 'لا توجد كورسات تشرحها بنفسك بعد')}</h3>
            <p className="mut">{t('A course counts as yours when you are its teacher and no other teacher is linked to it.', 'الكورس يُحسب لك لما تكون أنت مدرسه ومفيش مدرس تاني مربوط بيه.')}</p>
          </div>
        ) : (
          <div className="grid">
            {subs.map((s) => (
              <div className="sub" key={s.id}>
                <i className="wmk mk" aria-hidden="true" />
                <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
                <h3 style={{ margin: 0 }}>{s.name}</h3>
                <span className="small mut">{trackName(s.universities, t)}{courseScope(s, t) ? ` · ${courseScope(s, t)}` : ''}{s.published ? '' : ` · ${t('Hidden from students', 'مخفي عن الطلاب')}`}</span>
                <span className="meta"><span><b>{per[s.id]?.size || 0}</b> {t('students', 'طالب')}</span><span>{s.lessons?.[0]?.count || 0} {t('lessons', 'درس')}</span></span>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                  <Link className="btn sm" href={`/staff/lesson/new?subject=${s.id}`}>{t('Add lesson', 'إضافة درس')}</Link>
                  <Link className="btn sm dark" href={`/staff/subjects/${s.id}`}>{t('Content & students', 'المحتوى والطلاب')}</Link>
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/exams?subject=${s.id}`}>{t('Exams', 'الاختبارات')}</Link>
                </span>
              </div>
            ))}
          </div>
        )}
      </div></div>
    </>
  );
}
