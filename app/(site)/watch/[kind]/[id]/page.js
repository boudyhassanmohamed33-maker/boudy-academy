import Link from 'next/link';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { requireStudent } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { canViewLesson, canViewReview, canViewItem } from '@/lib/access';
import { bunnyEmbedUrl, bunnyEnabled } from '@/lib/bunny';
import { parseVideoUrl, embedUrl } from '@/lib/video';
import { fmtT } from '@/lib/util';
import Player from '@/components/Player';
import FunWatch from '@/components/fun/FunWatch';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Watch', robots: { index: false } };

export default async function Watch({ params, searchParams }) {
  const { kind, id } = await params;
  const sp = await searchParams;
  if (!['lesson', 'solution', 'review', 'item'].includes(kind)) notFound();
  const { sb, user, profile } = await requireStudent();
  const ad = supabaseAdmin();
  const { t: tr } = await getT();

  // 1) access check first; the video link is read only after it passes
  let title, link, bunnyId, subjectId, chapters = [];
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
    const { data: l } = await ad.from('lessons').select('*').eq('id', id).single();
    if (!l || !(await canViewLesson(user.id, l.id))) notFound();
    const { data: v } = await ad.from('lesson_videos').select('video_url, solution_url').eq('lesson_id', id).maybeSingle();
    subjectId = l.subject_id;
    if (kind === 'solution') { title = `${tr('Solution', 'الحل')}: ${l.title}`; link = v?.solution_url; bunnyId = l.solution_video_id; }
    else { title = l.title; link = v?.video_url; bunnyId = l.bunny_video_id; chapters = Array.isArray(l.chapters) ? l.chapters : []; }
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
  const { data: fun } = kind === 'lesson' ? await sb.rpc('my_lesson_fun', { p_lesson: id }) : { data: null };
  const acts = Array.isArray(fun) ? fun : [];
  const player = { src, yt, start: t, title, mark, lessonId: kind === 'lesson' ? id : null };

  return (
    <div className="band">
      <div className="wrap">
        <Link className="back" href={`/subjects/${subjectId}`} style={{ color: 'var(--mut)' }}>{tr('‹ Back to course', '‹ العودة إلى الكورس')}</Link>
        <h2>{title}</h2>
        {acts.length
          ? <FunWatch key={`${yt || src}-${t}`} player={player} acts={acts} />
          : <Player key={`${yt || src}-${t}`} {...player} />}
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
