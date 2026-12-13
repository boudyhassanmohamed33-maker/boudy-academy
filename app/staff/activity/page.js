import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { roleLabel } from '@/lib/roles';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Who did what' };

const DAYS = [7, 30];

// Who did what on the team: time active, replies, late replies, sessions closed with no reply, uploads, requests.
export default async function Activity({ searchParams }) {
  const { sb } = await requireAdmin();
  const { lang, t } = await getT();
  const sp = await searchParams;
  const days = DAYS.includes(Number(sp?.d)) ? Number(sp.d) : 7;
  const from = new Date(Date.now() - days * 864e5);
  const fromDay = from.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const [{ data: team }, { data: act }, { data: waits }, { data: closes }, { data: ups }, { data: reqs }] = await Promise.all([
    sb.from('profiles').select('id, full_name, avatar_path, role, staff_track').in('role', ['teacher', 'assistant', 'manager', 'sales']).is('removed_at', null).eq('is_test', false).order('role').order('full_name'),
    sb.from('staff_activity').select('staff_id, minutes').gte('day', fromDay),
    sb.from('chat_waits').select('chat_id, answered_by, answered_at, late').gte('answered_at', from.toISOString()).not('answered_by', 'is', null).order('answered_at', { ascending: false }).limit(3000),
    sb.from('chat_waits').select('chat_id, closed_by, asked_at').eq('unanswered', true).gte('asked_at', from.toISOString()).limit(1000),
    sb.from('assistant_uploads').select('id, staff_id, field, status, created_at, lessons(title)').gte('created_at', from.toISOString()).order('created_at', { ascending: false }).limit(500),
    sb.from('change_requests').select('id, requested_by, summary, status, created_at').gte('created_at', from.toISOString()).order('created_at', { ascending: false }).limit(500),
  ]);
  const add = (m, k, n = 1) => { if (k) m[k] = (m[k] || 0) + n; };
  const mins = {}, replies = {}, late = {}, noReply = {}, upN = {}, reqN = {};
  for (const a of act || []) add(mins, a.staff_id, a.minutes);
  for (const w of waits || []) { add(replies, w.answered_by); if (w.late) add(late, w.answered_by); }
  for (const c of closes || []) add(noReply, c.closed_by);
  for (const u of ups || []) add(upN, u.staff_id);
  for (const r of reqs || []) add(reqN, r.requested_by);
  const hm = (m) => { m = Number(m) || 0; return m >= 60 ? t(`${Math.floor(m / 60)} h ${m % 60} min`, `${Math.floor(m / 60)} س ${m % 60} د`) : t(`${m} min`, `${m} د`); };
  const name = Object.fromEntries((team || []).map((p) => [p.id, p.full_name || t('Team member', 'عضو بالفريق')]));
  const kindName = (f) => (f === 'video' ? t('solution video', 'فيديو حل') : f === 'solpdf' ? t('solution PDF', 'PDF حل') : t('lecture PDF', 'PDF محاضرة'));
  // one list of the latest things that happened, newest first
  const feed = [
    ...(waits || []).slice(0, 60).map((w) => ({ at: w.answered_at, who: w.answered_by, href: `/staff/chats/${w.chat_id}`, text: w.late ? t('replied to a student (late)', 'رد على طالب (متأخر)') : t('replied to a student', 'رد على طالب') })),
    ...(closes || []).map((c) => ({ at: c.asked_at, who: c.closed_by, href: `/staff/chats/${c.chat_id}`, text: t('closed a session with no reply', 'أنهى جلسة بدون رد'), bad: true })),
    ...(ups || []).map((u) => ({ at: u.created_at, who: u.staff_id, href: '/staff/uploads' + (u.status === 'waiting' ? '' : '?show=done'), text: `${t('added a', 'أضاف')} ${kindName(u.field)}${u.lessons?.title ? ` · ${u.lessons.title}` : ''}` })),
    ...(reqs || []).map((r) => ({ at: r.created_at, who: r.requested_by, href: '/staff/approvals', text: `${t('asked for a change:', 'طلب تعديل:')} ${r.summary}` })),
  ].filter((x) => x.at && name[x.who]).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 60);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{t('Who did what', 'مين عمل إيه')}</h2>
      <p className="small mut">{t('Your team over the last days: time on the site, replies to students, late replies, sessions closed with no reply, uploads and change requests.', 'فريقك في آخر أيام: الوقت على الموقع، الردود على الطلاب، الردود المتأخرة، الجلسات اللي اتقفلت من غير رد، الرفع، وطلبات التعديل.')}</p>
      <p className="seg" style={{ display: 'inline-flex', margin: '6px 0 14px' }}>
        {DAYS.map((d) => <Link key={d} href={`/staff/activity?d=${d}`} className={d === days ? 'on' : ''} style={{ padding: '6px 12px', textDecoration: 'none' }}>{t(`Last ${d} days`, d === 7 ? 'آخر 7 أيام' : 'آخر 30 يومًا')}</Link>)}
      </p>
      {!team?.length ? <p className="panel mut">{t('No team members yet.', 'لا يوجد أعضاء في الفريق بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Member', 'العضو')}</th><th>{t('Active', 'نشط')}</th><th>{t('Replies', 'ردود')}</th><th>{t('Late', 'متأخرة')}</th><th>{t('Closed, no reply', 'قفل بدون رد')}</th><th>{t('Uploads', 'رفع')}</th><th>{t('Requests', 'طلبات')}</th></tr></thead>
          <tbody>
            {team.map((p) => (
              <tr key={p.id}>
                <td><span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Avatar id={p.id} path={p.avatar_path} name={p.full_name} size={30} /><span><b>{p.full_name}</b><br /><span className="small mut">{roleLabel(p, lang)}</span></span></span></td>
                <td>{hm(mins[p.id])}</td>
                <td>{['teacher', 'assistant'].includes(p.role) ? <Link href={`/staff/review?who=${p.id}`}>{replies[p.id] || 0}</Link> : '·'}</td>
                <td>{late[p.id] ? <span className="tag bad">{late[p.id]}</span> : 0}</td>
                <td>{noReply[p.id] ? <span className="tag bad">{noReply[p.id]}</span> : 0}</td>
                <td>{upN[p.id] ? <Link href="/staff/uploads">{upN[p.id]}</Link> : 0}</td>
                <td>{reqN[p.id] ? <Link href="/staff/approvals">{reqN[p.id]}</Link> : 0}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      <h3 style={{ marginTop: 22 }}>{t('Latest', 'آخر ما حدث')}</h3>
      {!feed.length ? <p className="mut small">{t('Nothing in these days.', 'لا يوجد شيء في هذه الأيام.')}</p> : (
        <ul className="feed">
          {feed.map((f, i) => (
            <li key={i}><span className="small mut">{cairo(f.at, lang)}</span> · <b>{name[f.who]}</b>{' '}<Link href={f.href} className={f.bad ? 'err' : ''}>{f.text}</Link></li>
          ))}
        </ul>
      )}
    </div></div>
  );
}
