import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { requireStudent } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { canViewLesson, canViewReview, canViewItem, hasSubjectAccess } from '@/lib/access';
import { lateCheck } from '@/lib/late';
import ViewRequest from '@/components/ViewRequest';
import { cairo } from '@/lib/util';
import { bunnyEmbedUrl, bunnyEnabled } from '@/lib/bunny';
import { parseVideoUrl, embedUrl } from '@/lib/video';
import { fmtT } from '@/lib/util';
import Player from '@/components/Player';
import FunWatch from '@/components/fun/FunWatch';
import RealApps from '@/components/RealApps';
import { signMany } from '@/lib/media';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Watch', robots: { index: false } };

export default async function Watch({ params, searchParams }) {
  const { kind, id } = await params;
  const sp = await searchParams;
  if (!['lesson', 'solution', 'review', 'item'].includes(kind)) notFound();
  const { sb, user, profile } = await requireStudent();
  const ad = supabaseAdmin();
  const { lang, t: tr } = await getT();
  const student = profile.role === 'student';
  // a student late on a lesson past the warning goes on hold here (the notifications go out after the page)
  if (student && (await lateCheck(sb, user.id))) redirect('/on-hold');

  // 1) access check first; the video link is read only after it passes
  let title, link, bunnyId, subjectId, chapters = [], lessonRow = null;
  if (kind === 'item') {
    // an extra video or solution video added under a lesson, review or book
    const { data: it } = await ad.from('content_items').select('*').eq('id', id).maybeSingle();
    if (!it || !['video', 'solution_video', 'homework_video'].includes(it.kind) || !(await canViewItem(user.id, it.id))) notFound();
    let parent = null;
    if (it.lesson_id) parent = (await ad.from('lessons').select('title, subject_id').eq('id', it.lesson_id).maybeSingle()).data;
    else if (it.review_id) parent = (await ad.from('reviews').select('title, subject_id').eq('id', it.review_id).maybeSingle()).data;
    else if (it.material_id) parent = (await ad.from('materials').select('title, subject_id').eq('id', it.material_id).maybeSingle()).data;
    if (!parent) notFound();
    const { data: v } = await ad.from('content_item_links').select('url').eq('item_id', id).maybeSingle();
    const label = it.title || (it.kind === 'solution_video' ? tr('Solution video', 'فيديو الحل') : it.kind === 'homework_video' ? tr('Homework solution video', 'فيديو حل الواجب') : tr('Video', 'فيديو'));
    title = `${parent.title}: ${label}`; subjectId = parent.subject_id; link = v?.url;
  } else if (kind === 'review') {
    const { data: r } = await ad.from('reviews').select('*').eq('id', id).single();
    if (!r || !(await canViewReview(user.id, r.id))) notFound();
    const { data: v } = await ad.from('review_videos').select('video_url').eq('review_id', id).maybeSingle();
    title = r.title; subjectId = r.subject_id; link = v?.video_url; bunnyId = r.bunny_video_id;
  } else {
    const { data: l } = await ad.from('lessons').select('*').eq('id', id).maybeSingle();
    if (!l) notFound();
    if (profile.role === 'manager') {
      // the admin assistant watches a lesson once (when the admin switched it on): 3 hours from the first open
      const { data: st } = await sb.rpc('manager_lesson_state', { p_lesson: id });
      if (st !== 'new' && st !== 'ok' && st !== 'used') notFound();
      if (st === 'used') return <Gate title={l.title} back={`/staff/subjects/${l.subject_id}`} msg={tr('You already watched this lesson once. The admin can allow it again from the Team page.', 'شاهدت هذه الحصة مرة بالفعل. يمكن للمدير السماح بها مرة أخرى من صفحة الفريق.')} tr={tr} />;
      if (st === 'new' && sp?.go !== '1') return <Gate title={l.title} back={`/staff/subjects/${l.subject_id}`} go={`?go=1`} msg={tr('This lesson opens for you once: 3 hours from now, then it closes. Open it now?', 'هذه الحصة تُفتح لك مرة واحدة: لمدة 3 ساعات من الآن ثم تُغلق. هل تريد فتحها الآن؟')} tr={tr} />;
      if (st === 'new') { const { data: r } = await sb.rpc('manager_open_lesson', { p_lesson: id }); if (r !== 'ok') notFound(); }
    } else if (!(await canViewLesson(user.id, l.id))) {
      // a school student who did not pass the previous lesson's exam sees why, not "page not found"
      if (student && (await hasSubjectAccess(user.id, l.subject_id))) {
        const { data: prevId } = await ad.rpc('lesson_exam_block', { p_student: user.id, p_lesson: id });
        if (prevId) {
          const { data: prev } = await ad.from('lessons').select('title').eq('id', prevId).maybeSingle();
          return <Gate title={l.title} back={`/subjects/${l.subject_id}`} tr={tr}
            msg={tr(`To open this lesson, pass the exam of «${prev?.title || ''}» with at least half the marks.`, `لفتح هذه الحصة يجب اجتياز امتحان «${prev?.title || ''}» بنسبة 50% على الأقل.`)} go="/exams" goLabel={tr('Go to exams', 'الذهاب إلى الاختبارات')} />;
        }
      }
      notFound();
    }
    lessonRow = l;
    const { data: v } = await ad.from('lesson_videos').select('video_url, solution_url').eq('lesson_id', id).maybeSingle();
    subjectId = l.subject_id;
    if (kind === 'solution') { title = `${tr('Solution', 'الحل')}: ${l.title}`; link = v?.solution_url; bunnyId = l.solution_video_id; }
    else { title = l.title; link = v?.video_url; bunnyId = l.bunny_video_id; chapters = Array.isArray(l.chapters) ? l.chapters : []; }
  }

  // 1b) the view limit (lesson video only): no views left = a request form in place of the video
  let left = null;
  if (kind === 'lesson' && student) {
    const [{ data: v }, { data: rq }] = await Promise.all([
      sb.rpc('views_left', { p_lesson: id }),
      sb.from('view_requests').select('status').eq('lesson_id', id).eq('student_id', user.id).eq('status', 'pending').limit(1),
    ]);
    left = typeof v === 'number' ? v : null;
    if (left === 0) {
      return (
        <div className="band"><div className="wrap">
          <Link className="back" href={`/subjects/${subjectId}`} style={{ color: 'var(--mut)' }}>{tr('‹ Back to course', '‹ العودة إلى الكورس')}</Link>
          <h2>{title}</h2>
          <ViewRequest lessonId={id} pending={!!rq?.length} max={lessonRow?.max_views || 3} />
        </div></div>
      );
    }
  }

  // 2) build the player address
  const t = Math.max(0, parseInt(sp?.t || '0', 10) || 0);
  const parsed = parseVideoUrl(link);
  const h = await headers();
  const host = h.get('x-forwarded-host') || h.get('host') || '';
  const origin = host ? `${h.get('x-forwarded-proto') || 'https'}://${host}` : '';
  const yt = parsed?.provider === 'youtube' ? parsed.id : null;
  let src = parsed ? embedUrl(parsed, t, { api: true, origin }) : null;
  if (!src && bunnyId && bunnyEnabled()) src = bunnyEmbedUrl(bunnyId, { startAt: t });
  if (!src) notFound();
  const canJump = !parsed || parsed.provider === 'youtube';
  const mark = profile.student_code || 'BoUdy Academy';
  // the lesson's activities (questions, games, labs), only those the teacher shows; never the answers
  const [{ data: fun }, { data: real0 }] = kind === 'lesson'
    ? await Promise.all([sb.rpc('my_lesson_fun', { p_lesson: id }), sb.rpc('my_lesson_real', { p_lesson: id })])
    : [{ data: null }, { data: null }];
  // the lesson's real-life applications (the course's team writes them)
  const real = Array.isArray(real0) ? real0 : [];
  const realPics = real.length ? await signMany('quest-media', real.map((r) => r.image), 3600) : {};
  const acts = Array.isArray(fun) ? fun : [];
  const player = { src, yt, start: t, title, mark, lessonId: kind === 'lesson' ? id : null };

  return (
    <div className="band">
      <div className="wrap">
        <Link className="back" href={`/subjects/${subjectId}`} style={{ color: 'var(--mut)' }}>{tr('‹ Back to course', '‹ العودة إلى الكورس')}</Link>
        <h2>{title}</h2>
        {kind === 'lesson' && student && (left != null || lessonRow?.watch_by) && (
          <p className="small mut" style={{ marginTop: -6 }}>
            {left != null && <span className="tag">{tr(`Views left: ${left}`, `مرات المشاهدة المتبقية: ${left}`)}</span>}{' '}
            {lessonRow?.watch_by && <span className={`tag ${new Date(lessonRow.watch_by) < new Date() ? 'bad' : 'or'}`}>{tr('Watch by', 'شاهدها قبل')} {cairo(lessonRow.watch_by, lang)}</span>}
          </p>
        )}
        {acts.length
          ? <FunWatch key={`${yt || src}-${t}`} player={player} acts={acts} />
          : <Player key={`${yt || src}-${t}`} {...player} />}
        <RealApps rows={real} pics={realPics} />
        {chapters.length > 0 && canJump && (
          <div className="panel" style={{ marginTop: 16 }}>
            <h3>{tr('Chapters', 'أجزاء الفيديو')}</h3>
            <div className="chap" style={{ maxHeight: 'none', padding: 0 }}>
              {chapters.map((c, i) => (
                <Link key={i} href={`?t=${c.t}`} className="btn ghost sm" style={{ justifyContent: 'flex-start', color: 'var(--ink)', borderWidth: 1 }}>
                  <span dir="ltr" style={{ color: 'var(--orInk)', minWidth: 64, fontWeight: 700 }}>{fmtT(c.t)}</span>{c.title}
                </Link>
              ))}
            </div>
          </div>
        )}
        
      </div>
    </div>
  );
}

// a short notice in place of the video (admin assistant's one view, or a lesson closed by the exam rule)
function Gate({ title, msg, back, go, goLabel, tr }) {
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 640 }}>
      <Link className="back" href={back} style={{ color: 'var(--mut)' }}>{tr('‹ Back', '‹ رجوع')}</Link>
      <h2>{title}</h2>
      <div className="panel">
        <p style={{ marginTop: 0 }}>{msg}</p>
        {go && <Link className="btn" href={go}>{goLabel || tr('Open now', 'افتح الآن')}</Link>}
      </div>
    </div></div>
  );
}
