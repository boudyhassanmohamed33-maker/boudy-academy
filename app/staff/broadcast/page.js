import { requireAdminOrManager } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { trackName, sortTracks } from '@/lib/tracks';
import { roleLabel } from '@/lib/roles';
import BroadcastForm from './BroadcastForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Academy messages' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TARGETS = { all: ['Everyone', 'الجميع'], students: ['Students only', 'الطلاب فقط'], assistants: ['Assistants only', 'المساعدين فقط'],
  teachers: ['Teachers only', 'المدرسين فقط'], person: ['One person', 'شخص بعينه'], picked: ['Chosen students', 'طلاب مختارون'] };

// The admin and the admin assistant send one message, as "BoUdy Academy", to everyone, to students, assistants or
// teachers only, to one person, or to students they pick. Nobody can reply. Messages to everyone are deleted
// 24 hours after each person reads them.
export default async function Broadcast({ searchParams }) {
  const { sb, user } = await requireAdminOrManager();
  const { lang, t } = await getT();
  const sp = (await searchParams) || {};
  const to = typeof sp.to === 'string' && UUID.test(sp.to) ? sp.to : '';
  const [{ data: students }, { data: team }, { data: aud }, { data: subjects }, { data: unis }, { data: sent }] = await Promise.all([
    sb.from('profiles').select('id, full_name, student_code, email, university_id, approval').eq('role', 'student').eq('blocked', false)
      .is('removed_at', null).eq('is_test', false).order('full_name').limit(5000),
    sb.from('profiles').select('id, full_name, email, role, staff_track').in('role', ['teacher', 'assistant', 'manager', 'admin']).eq('blocked', false)
      .is('removed_at', null).eq('is_test', false).order('full_name').limit(1000),
    sb.rpc('academy_audience'),
    sb.from('subjects').select('id, name, university_id').order('name').limit(1000),
    sb.from('universities').select('id, name, kind, position').limit(200),
    sb.from('academy_messages').select('id, body, audience, target, vanish, created_at, profiles(full_name)').order('created_at', { ascending: false }).limit(20),
  ]);
  const ok = new Set((students || []).map((s) => s.id));
  const approved = (students || []).filter((s) => !s.approval || s.approval === 'approved').length;
  const others = (team || []).filter((p) => p.id !== user?.id);
  const nRole = (...r) => others.filter((p) => r.includes(p.role)).length;
  const counts = { students: approved, assistants: nRole('assistant', 'manager'), teachers: nRole('teacher'), all: approved + others.length };
  const people = others.map((p) => ({ id: p.id, name: p.full_name || '', code: '', email: p.email || '', role: roleLabel(p, lang) }));
  // ?to= opens the form on one person (a student who asked for a course, a team member)
  let startPerson = '';
  if (to && (ok.has(to) || people.some((p) => p.id === to))) startPerson = to;
  const bySub = {};
  for (const r of Array.isArray(aud) ? aud : []) {
    if (!ok.has(r.student_id)) continue;
    (bySub[r.subject_id] ||= []).push(r.student_id);
  }
  const groups = sortTracks(unis || []).map((u) => ({
    id: u.id,
    name: trackName(u, t),
    subjects: (subjects || []).filter((s) => s.university_id === u.id && bySub[s.id]?.length).map((s) => ({ id: s.id, name: s.name, ids: bySub[s.id] })),
  })).filter((g) => g.subjects.length);
  const sentIds = (sent || []).map((m) => m.id);
  const { data: inbox } = sentIds.length ? await sb.from('academy_inbox').select('message_id, read_at').in('message_id', sentIds).limit(50000) : { data: [] };
  const stats = {};
  for (const r of inbox || []) { const s = (stats[r.message_id] ||= { n: 0, read: 0 }); s.n++; if (r.read_at) s.read++; }
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{t('Academy messages', 'رسائل الأكاديمية')}</h2>
      <p className="small mut">{t('The message arrives from “BoUdy Academy” with a phone notification for those who turned notifications on. Recipients read it but cannot reply.',
        'الرسالة تصل باسم "BoUdy Academy" مع إشعار على الموبايل لمن فعّل الإشعارات. المستلم يقرأ فقط ولا يمكنه الرد.')}</p>
      <BroadcastForm students={(students || []).map((s) => ({ id: s.id, name: s.full_name || '', code: s.student_code || '', email: s.email || '' }))}
        groups={groups} people={people} counts={counts} startPerson={startPerson} />
      <h3 style={{ marginTop: 28 }}>{t('Sent messages', 'الرسائل المرسلة')}</h3>
      {!sent?.length && <p className="mut">{t('Nothing sent yet.', 'لم تُرسل رسائل بعد.')}</p>}
      <div className="sentlist">
        {(sent || []).map((m) => (
          <div className="panel sentrow" key={m.id}>
            <div className="txt" dir="auto">{m.body}</div>
            <div className="small mut">
              {cairo(m.created_at, lang)}{m.profiles?.full_name ? ` · ${m.profiles.full_name}` : ''}
              {' · '}{TARGETS[m.target] && m.target !== 'picked' && m.target !== 'person' ? t(...TARGETS[m.target]) : (m.audience || (TARGETS[m.target] ? t(...TARGETS[m.target]) : ''))}
              {' · '}{t(`${stats[m.id]?.n || 0} recipients, ${stats[m.id]?.read || 0} read`, `${stats[m.id]?.n || 0} مستلم، قرأها ${stats[m.id]?.read || 0}`)}
              {m.vanish ? ` · ${t('deleted 24h after reading', 'تُحذف بعد 24 ساعة من القراءة')}` : ''}
            </div>
          </div>
        ))}
      </div>
    </div></div>
  );
}
