import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { roleLabel } from '@/lib/roles';
import { trackName, sortTracks } from '@/lib/tracks';
import { cairo, fmtEGP } from '@/lib/util';
import { isoToCairo } from '@/lib/cairoTime';
import { deleteTask } from '@/app/actions/tasks';
import ConfirmButton from '@/components/Confirm';
import WorkForm from './WorkForm';
import { ReviewBox, MoveDue, EditTask } from './ReviewBox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tasks' };

const UUID = /^[0-9a-f-]{36}$/i;
const all0 = (x) => x || [];

// The admin's tasks page: assign a task to one team member, follow what is running, review what is done.
export default async function Work({ searchParams }) {
  const { lang, t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'teacher', 'manager'].includes(profile.role)) notFound();
  const admin = profile.role === 'admin';
  const mgr = profile.role === 'manager';
  const sp = await searchParams;
  const who = UUID.test(String(sp?.who || '')) ? sp.who : '';
  // a teacher sees only the science assistants who share one of his courses, and only the tasks he gave
  let mine = null;
  if (mgr) {
    // the admin team: scientific team and admin team members (not teachers, not themselves); real with real, test with test
    const { data: ppl } = await sb.from('profiles').select('id, full_name, email, phone, student_code, role, staff_track')
      .in('role', ['assistant', 'manager']).eq('blocked', false).is('removed_at', null).eq('is_test', !!profile.is_test).neq('id', user.id).order('full_name').limit(500);
    mine = { ids: null, ppl: ppl || [] };
  } else if (!admin) {
    const ad = supabaseAdmin();
    const [{ data: own }, { data: links }] = await Promise.all([
      ad.from('subjects').select('id').eq('teacher_id', user.id).limit(500),
      ad.from('staff_subjects').select('subject_id').eq('staff_id', user.id).limit(500),
    ]);
    const ids = [...new Set([...(own || []).map((x) => x.id), ...(links || []).map((x) => x.subject_id)])];
    const { data: mates } = ids.length ? await ad.from('staff_subjects').select('staff_id').in('subject_id', ids).limit(2000) : { data: [] };
    const mateIds = [...new Set((mates || []).map((x) => x.staff_id))].filter((x) => x !== user.id);
    const { data: ppl } = mateIds.length ? await ad.from('profiles').select('id, full_name, email, phone, student_code, role, staff_track')
      .in('id', mateIds).eq('role', 'assistant').eq('blocked', false).is('removed_at', null).order('full_name').limit(500) : { data: [] };
    mine = { ids, ppl: ppl || [] };
  }
  let q = sb.from('staff_tasks').select('id, assignee, title, details, proof, lesson_id, lesson_field, grant_kind, starts_at, due_at, amount, amount_pending, status, proof_url, proof_path, proof_name, done_at, late, review_note, reviewed_at, created_at, created_by, lessons(title, subjects(name))')
    .order('created_at', { ascending: false }).limit(300);
  if (who) q = q.eq('assignee', who);
  if (!admin) q = q.eq('created_by', user.id);
  const noIds = ['00000000-0000-0000-0000-000000000000'];
  const [{ data: team }, { data: subs }, { data: tasks }] = await Promise.all([
    admin ? sb.from('profiles').select('id, full_name, email, phone, student_code, role, staff_track').in('role', ['assistant', 'manager', 'teacher', 'admin']).eq('blocked', false).is('removed_at', null).order('full_name').limit(500)
      : Promise.resolve({ data: mine.ppl }),
    admin || mgr ? sb.from('subjects').select('id, name, universities(name, short, kind, position), lessons(id, title, position)').order('name').limit(500)
      : sb.from('subjects').select('id, name, universities(name, short, kind, position), lessons(id, title, position)').in('id', mine.ids.length ? mine.ids : noIds).order('name').limit(500),
    q,
  ]);
  const people = Object.fromEntries((team || []).map((m) => [m.id, m]));
  // the admin sees who gave each task when it was not the admin (a teacher or the admin team)
  const giverIds = admin ? [...new Set(all0(tasks).map((x) => x.created_by).filter((x) => x && !people[x]?.role?.startsWith('admin')))] : [];
  const { data: givers } = giverIds.length ? await sb.from('profiles').select('id, full_name, email, role').in('id', giverIds) : { data: [] };
  const giverOf = Object.fromEntries((givers || []).filter((g) => g.role !== 'admin').map((g) => [g.id, g]));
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
          {giverOf[x.created_by] && <span className="tag">{t('Given by', 'أسندها')} {giverOf[x.created_by].full_name || giverOf[x.created_by].email} · {roleLabel(giverOf[x.created_by], lang)}</span>}
        </span>
      </div>
      {where(x) && <span className="small mut">{where(x)}</span>}
      {x.details && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.details}</span>}
      {body}
    </div>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{admin ? t('Tasks', 'المهام') : mgr ? t('Team tasks', 'مهام الفريق') : t('Tasks for my scientific team', 'مهام التيم العلمي للمادة')}</h2>
      {mgr && <p className="small mut" style={{ marginTop: 0 }}>{t('Give a task to a member of the scientific team or the admin team, then follow it and review it here. These tasks carry no money, and the admin is notified of each one.', 'أسند مهمة لعضو في التيم العلمي أو التيم الإداري، وتابعها وراجعها من هنا. هذه المهام بدون مبالغ، ويصل المدير إشعار بكل مهمة.')}</p>}
      {!admin && !mgr && <p className="small mut" style={{ marginTop: 0 }}>{t('Give a task to a scientific team member of your own courses. You follow it and review it here. Tasks from a teacher carry no money; the admin handles pay.', 'أسند مهمة لعضو في التيم العلمي في نفس مادتك، وتابعها وراجعها من هنا. مهام المدرس بدون مبالغ، والمستحقات يحددها المدير.')}</p>}
      {!admin && !mgr && !mine.ppl.length && <p className="err small">{t('No scientific team member shares your courses yet. Ask the admin to add one to your course.', 'لا يوجد التيم العلمي مضاف لموادك بعد. اطلب من المدير إضافته لمادتك.')}</p>}
      {admin && <p className="small mut" style={{ marginTop: 0 }}>{t('Each task shows only to the person you give it to. When they finish it, you set its amount as you accept it. Only then is it added to their dues in Team pay and shown to them.', 'كل مهمة تظهر لعضو الفريق المكلّف بها فقط. بعد إنجازها تحدد مبلغها عند قبولها، وعندها فقط يُضاف إلى مستحقاته في مستحقات الفريق ويظهر له.')}</p>}
      <WorkForm mode={admin ? 'admin' : mgr ? 'manager' : 'teacher'} team={(team || []).map(({ id, full_name, email, role, student_code, phone }) => ({ id, full_name, email, role, student_code: student_code || '', phone: phone || '' }))} courses={ordered} who={who} />

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 22 }}>
        <span className="small mut">{t('Show', 'عرض')}:</span>
        <Link className={`btn sm ${who ? 'ghost' : 'dark'}`} style={who ? { color: 'var(--ink)' } : undefined} href="/staff/work">{t('Everyone', 'الجميع')}</Link>
        {who && <span className="tag">{people[who]?.full_name || people[who]?.email || ''}</span>}
        {admin && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/pay">{t('Team pay ›', 'مستحقات الفريق ›')}</Link>}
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
                  {admin && <MoveDue id={x.id} due={isoToCairo(x.due_at)} />}
                  {admin && <EditTask id={x.id} title={x.title} details={x.details || ''} />}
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
