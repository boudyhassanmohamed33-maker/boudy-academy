import { requireAdminOrManager } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { trackName, sortTracks } from '@/lib/tracks';
import BroadcastForm from './BroadcastForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Message students' };

// The admin and the admin assistant send one message, as "BoUdy Academy", to the students they pick:
// one student, everyone in a course, several courses, or a hand-made list.
export default async function Broadcast() {
  const { sb } = await requireAdminOrManager();
  const { lang, t } = await getT();
  const [{ data: students }, { data: aud }, { data: subjects }, { data: unis }, { data: sent }] = await Promise.all([
    sb.from('profiles').select('id, full_name, student_code, email, university_id').eq('role', 'student').eq('blocked', false)
      .is('removed_at', null).eq('is_test', false).order('full_name').limit(5000),
    sb.rpc('academy_audience'),
    sb.from('subjects').select('id, name, university_id').order('name').limit(1000),
    sb.from('universities').select('id, name, kind, position').limit(200),
    sb.from('academy_messages').select('id, body, audience, created_at, profiles(full_name)').order('created_at', { ascending: false }).limit(20),
  ]);
  const ok = new Set((students || []).map((s) => s.id));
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
      <h2>{t('Message students', 'رسالة للطلاب')}</h2>
      <p className="small mut">{t('The message reaches each student you pick in their messages, from “BoUdy Academy”, with the academy tone and a phone notification for those who turned notifications on.',
        'الرسالة توصل لكل طالب تختاره في رسائله باسم "BoUdy Academy"، بنغمة الأكاديمية وإشعار على الموبايل للي مفعّل الإشعارات.')}</p>
      <BroadcastForm students={(students || []).map((s) => ({ id: s.id, name: s.full_name || '', code: s.student_code || '', email: s.email || '' }))} groups={groups} />
      <h3 style={{ marginTop: 28 }}>{t('Sent messages', 'الرسائل المرسلة')}</h3>
      {!sent?.length && <p className="mut">{t('Nothing sent yet.', 'لم تُرسل رسائل بعد.')}</p>}
      <div className="sentlist">
        {(sent || []).map((m) => (
          <div className="panel sentrow" key={m.id}>
            <div className="txt" dir="auto">{m.body}</div>
            <div className="small mut">
              {cairo(m.created_at, lang)}{m.profiles?.full_name ? ` · ${m.profiles.full_name}` : ''}{m.audience ? ` · ${m.audience}` : ''}
              {' · '}{t(`${stats[m.id]?.n || 0} students, ${stats[m.id]?.read || 0} read`, `${stats[m.id]?.n || 0} طالب، قرأها ${stats[m.id]?.read || 0}`)}
            </div>
          </div>
        ))}
      </div>
    </div></div>
  );
}
