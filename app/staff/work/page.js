import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { roleLabel } from '@/lib/roles';
import { trackName, sortTracks } from '@/lib/tracks';
import { cairo, fmtEGP } from '@/lib/util';
import { isoToCairo } from '@/lib/cairoTime';
import { deleteTask } from '@/app/actions/tasks';
import ConfirmButton from '@/components/Confirm';
import WorkForm from './WorkForm';
import { ReviewBox, MoveDue } from './ReviewBox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tasks' };

const UUID = /^[0-9a-f-]{36}$/i;

// The admin's tasks page: assign a task to one team member, follow what is running, review what is done.
export default async function Work({ searchParams }) {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const who = UUID.test(String(sp?.who || '')) ? sp.who : '';
  let q = sb.from('staff_tasks').select('id, assignee, title, details, proof, lesson_id, lesson_field, grant_kind, starts_at, due_at, amount, amount_pending, status, proof_url, proof_path, proof_name, done_at, late, review_note, reviewed_at, created_at, lessons(title, subjects(name))')
    .order('created_at', { ascending: false }).limit(300);
  if (who) q = q.eq('assignee', who);
  const [{ data: team }, { data: subs }, { data: tasks }] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, phone, student_code, role, staff_track').in('role', ['assistant', 'manager', 'teacher', 'admin']).eq('blocked', false).is('removed_at', null).order('full_name').limit(500),
    sb.from('subjects').select('id, name, universities(name, short, kind, position), lessons(id, title, position)').order('name').limit(500),
    q,
  ]);
  const people = Object.fromEntries((team || []).map((m) => [m.id, m]));
  const courses = (subs || []).map((s) => ({
    id: s.id, name: s.name, track: s.universities ? (s.universities.short || trackName(s.universities, t)) : '', u: s.universities,
    lessons: [...(s.lessons || [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0)).map((l) => ({ id: l.id, title: l.title, position: l.position })),
  }));
  const ordered = sortTracks(courses.map((c) => ({ ...c.u, c }))).map((x) => x.c);
  const all = tasks || [];
  const running = all.filter((x) => x.status === 'open' || x.status === 'returned');
  const toReview = all.filter((x) => x.status === 'done');
  const accepted = all.filter((x) => x.status === 'approved').slice(0, 40);
  const now = Date.now();
  const personOf = (x) => people[x.assignee];
  const nameOf = (x) => personOf(x)?.full_name || personOf(x)?.email || t('Former member', 'عضو سابق');
  const proofLink = (x) => (x.proof_url ? <a href={x.proof_url} target="_blank" rel="noopener noreferrer" dir="ltr">{t('Open the link', 'فتح الرابط')}</a>
    : x.proof_path ? <a href={`/api/file/task/${x.id}`} target="_blank" rel="noopener noreferrer">{x.proof_name || t('Open the file', 'فتح الملف')}</a> : null);
  const where = (x) => (x.lessons ? `${x.lessons.subjects?.name ? `${x.lessons.subjects.name} · ` : ''}${x.lessons.title}` : '');
  const row = (x, body) => (
    <div className="workrow" key={x.id}>
      <div className="top">
        <span><b>{x.title}</b><br /><span className="small mut"><Link href={`/staff/work?who=${x.assignee}`}>{nameOf(x)}</Link> · {roleLabel(personOf(x), lang)}</span></span>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {x.amount_pending ? (x.status === 'done' && <span className="tag bad">{t('Amount to set', 'يحتاج تحديد المبلغ')}</span>)
            : Number(x.amount) > 0 && <span className="tag or">{fmtEGP(x.amount, lang)}</span>}
          {x.grant_kind === 'signups' && <span className="tag">{t('Following sign-ups', 'متابعة التسجيلات')}</span>}
        </span>
      </div>
      {where(x) && <span className="small mut">{where(x)}</span>}
      {x.details && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.details}</span>}
      {body}
    </div>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{t('Tasks', 'المهام')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Each task shows only to the person you give it to. When they finish it, you set its amount as you accept it. Only then is it added to their dues in Team pay and shown to them.', 'كل مهمة تظهر لعضو الفريق المكلّف بها فقط. بعد إنجازها تحدد مبلغها عند قبولها، وعندها فقط يُضاف إلى مستحقاته في مستحقات الفريق ويظهر له.')}</p>
      <WorkForm team={(team || []).map(({ id, full_name, email, role, student_code, phone }) => ({ id, full_name, email, role, student_code: student_code || '', phone: phone || '' }))} courses={ordered} who={who} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 22 }}>
        <span className="small mut">{t('Show', 'عرض')}:</span>
        <Link className={`btn sm ${who ? 'ghost' : 'dark'}`} style={who ? { color: 'var(--ink)' } : undefined} href="/staff/work">{t('Everyone', 'الجميع')}</Link>
        {who && <span className="tag">{people[who]?.full_name || people[who]?.email || ''}</span>}
        <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/pay">{t('Team pay ›', 'مستحقات الفريق ›')}</Link>
      </div>

      <h3 style={{ marginTop: 18 }}>{t('Waiting for your review', 'بانتظار مراجعتك')} <span className="tag">{toReview.length}</span></h3>
      {!toReview.length ? <p className="mut small">{t('Nothing to review.', 'لا يوجد ما يحتاج مراجعة.')}</p> : (
        <div className="worklist">
          {toReview.map((x) => row(x, (
            <div className="acts" style={{ justifyContent: 'space-between' }}>
              <span className="small">
                {t('Done', 'تمت')} {x.done_at ? cairo(x.done_at, lang) : ''}{' '}
                {x.due_at ? (x.late ? <span className="tag bad">{t('Late', 'متأخرة')}</span> : <span className="tag ok">{t('On time', 'في الموعد')}</span>) : null}
                {proofLink(x) && <> · {proofLink(x)}</>}
              </span>
              <ReviewBox id={x.id} needAmount={!!x.amount_pending} />
            </div>
          )))}
        </div>
      )}

      <h3 style={{ marginTop: 22 }}>{t('Running', 'قيد التنفيذ')} <span className="tag">{running.length}</span></h3>
      {!running.length ? <p className="mut small">{t('No running tasks.', 'لا توجد مهام قيد التنفيذ.')}</p> : (
        <div className="worklist">
          {running.map((x) => {
            const late = x.due_at && new Date(x.due_at).getTime() < now;
            const soon = new Date(x.starts_at).getTime() > now;
            return row(x, (
              <div className="acts" style={{ justifyContent: 'space-between' }}>
                <span className="small">
                  {soon ? <>{t('Starts', 'تبدأ')} {cairo(x.starts_at, lang)}</> : <>{t('Since', 'منذ')} {cairo(x.starts_at, lang)}</>}
                  {x.due_at ? <> · {t('Due', 'الموعد')} {cairo(x.due_at, lang)}</> : null}{' '}
                  {late && <span className="tag bad">{t('Past due', 'تجاوزت الموعد')}</span>}
                  {x.status === 'returned' && <span className="tag bad">{t('Sent back', 'أُعيدت للتعديل')}</span>}
                </span>
                <span style={{ display: 'grid', gap: 6 }}>
                  <MoveDue id={x.id} due={isoToCairo(x.due_at)} />
                  <form action={deleteTask}><input type="hidden" name="id" value={x.id} /><ConfirmButton msg={t("Delete this task?", "حذف هذه المهمة؟")}>{t('Delete', 'حذف')}</ConfirmButton></form>
                </span>
              </div>
            ));
          })}
        </div>
      )}

      <h3 style={{ marginTop: 22 }}>{t('Accepted', 'مقبولة')}</h3>
      {!accepted.length ? <p className="mut small">{t('None yet.', 'لا يوجد بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Task', 'المهمة')}</th><th>{t('Team member', 'عضو الفريق')}</th><th>{t('Finished', 'الإنجاز')}</th><th>{t('Timing', 'الموعد')}</th><th>{t('Amount', 'المبلغ')}</th></tr></thead>
          <tbody>
            {accepted.map((x) => (
              <tr key={x.id}>
                <td>{x.title}{proofLink(x) && <div className="small">{proofLink(x)}</div>}</td>
                <td>{nameOf(x)}</td>
                <td>{x.done_at ? cairo(x.done_at, lang) : ''}</td>
                <td>{x.due_at ? (x.late ? <span className="tag bad">{t('Late', 'متأخرة')}</span> : <span className="tag ok">{t('On time', 'في الموعد')}</span>) : '—'}</td>
                <td>{Number(x.amount) > 0 ? fmtEGP(x.amount, lang) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div></div>
  );
}
