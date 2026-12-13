import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { isStaff } from '@/lib/roles';
import { initials, cairo } from '@/lib/util';
import { missingDetails } from '@/lib/profile';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dashboard' };

// The student's home after signing in: their courses, their chats and what is left to fill in on their profile.
export default async function Dashboard() {
  const { sb, user, profile } = await requireStudent();
  if (isStaff(profile)) redirect('/staff');
  if (!profile.university_id) redirect('/universities');
  const now = new Date().toISOString();
  const [{ data: uni }, { data: ovs }, { data: subsc }, { data: chats }] = await Promise.all([
    sb.from('universities').select('name, kind').eq('id', profile.university_id).single(),
    sb.from('access_overrides').select('subject_id, state').eq('student_id', user.id).is('lesson_id', null),
    sb.from('subscriptions').select('subject_id').eq('student_id', user.id).lte('starts_at', now).gte('ends_at', now),
    sb.from('chats').select('id, title, status, waiting_since, last_message_at, subjects(name)').eq('student_id', user.id).order('last_message_at', { ascending: false }).limit(5),
  ]);
  const locked = new Set((ovs || []).filter((o) => o.state === 'locked').map((o) => o.subject_id));
  const ids = [...new Set([...(ovs || []).filter((o) => o.state === 'open' || o.state === 'all').map((o) => o.subject_id), ...(subsc || []).map((s) => s.subject_id)])].filter((id) => !locked.has(id));
  const { data: mine } = ids.length ? await sb.from('subjects').select('id, name, name_en, code, color, lessons(count)').in('id', ids).order('name') : { data: [] };
  const school = uni?.kind === 'school';
  const missing = missingDetails(profile, school);
  const openChats = (chats || []).filter((c) => c.status === 'open').length;
  const first = (profile.full_name || '').trim().split(/\s+/)[0];
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Cairo' }).format(new Date()));
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <>
      <section className="welcome">
        <div className="eyebrow2">{greet}</div>
        <h1>Welcome back{first ? <>, <em>{first}</em></> : ''}</h1>
        <p>{school ? 'Thanaweya Amma' : uni?.name}</p>
        <div className="rule" />
      </section>
      <div className="bigcards">
        <Link className="bigcard c1" href="/subjects">
          <div className="art"><Icon n="book" /></div>
          <h3>Browse courses</h3>
          <Ar>تصفح المواد المتاحة لك</Ar>
          <span className="go">Explore courses <Icon n="arrow" /></span>
        </Link>
        <Link className="bigcard c2" href={mine?.length ? `/subjects/${mine[0].id}` : '/subjects'}>
          <span className="num">{mine?.length || 0}</span>
          <div className="art"><Icon n="play" /></div>
          <h3>My courses</h3>
          <Ar>تابع المحاضرات المتاحة لك</Ar>
          <span className="go">Continue learning <Icon n="arrow" /></span>
        </Link>
        <Link className="bigcard c3" href="/ask">
          {openChats > 0 && <span className="num">{openChats}</span>}
          <div className="art"><Icon n="chat" /></div>
          <h3>Ask the team</h3>
          <Ar>أرسل سؤالك وتلقَّ الرد في المحادثة</Ar>
          <span className="go">Open questions <Icon n="arrow" /></span>
        </Link>
      </div>
      <div className="band" style={{ paddingTop: 8 }}>
        <div className="wrap" style={{ maxWidth: "none" }}>
          <div className="dgrid">
            <div className="card">
              <h3>My courses <Link href="/subjects">All courses ›</Link></h3>
              {!mine?.length && <p className="mut" style={{ margin: 0 }}>No courses are open to you yet.</p>}
              {(mine || []).map((s) => (
                <Link className="mini" key={s.id} href={`/subjects/${s.id}`}>
                  <span className="ic" style={{ background: s.color }}>{initials(s)}</span>
                  <span><b>{s.name}</b><small>{s.lessons?.[0]?.count || 0} lessons</small></span>
                </Link>
              ))}
            </div>
            <div className="stack">
              {missing.length > 0 && (
                <div className="card todo">
                  <h3 style={{ marginBottom: 6 }}>Complete your profile</h3>
                  <p className="small" style={{ margin: '0 0 12px' }}>{missing.join(', ')}</p>
                  <Link className="btn sm" href="/account">Complete profile</Link>
                </div>
              )}
              <div className="card">
                <h3>Recent chats <Link href="/ask">All ›</Link></h3>
                {!chats?.length && <p className="mut" style={{ margin: 0 }}>No chats yet.</p>}
                {(chats || []).map((c) => (
                  <Link className="mini" key={c.id} href={`/ask/${c.id}`}>
                    <span style={{ flex: 1 }}><b>{c.title}</b><small>{c.subjects?.name} · {cairo(c.last_message_at)}</small></span>
                    {c.status !== 'open' ? <span className="tag">Closed</span> : c.waiting_since ? <span className="tag or">Awaiting</span> : <span className="tag ok">Answered</span>}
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
