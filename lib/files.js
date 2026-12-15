import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { canViewLesson, hasSubjectAccess, canViewReview, canViewItem } from './access';
import { parseDriveFile } from './video';

// course files that students read inside the site (PDF reader), never download
export const READER_KINDS = ['lesson-pdf', 'lesson-sol', 'review', 'material', 'item'];
// the kinds of extra items that are PDFs (read in the reader), the rest are videos
export const PDF_ITEM_KINDS = ['sheet', 'solution_pdf', 'questions', 'answers', 'homework', 'homework_solution'];

// Finds a course file and checks the signed-in user may open it.
// Returns { ok, bucket, path, driveId, title, subjectId }
export async function courseFile(kind, id, userId) {
  if (!READER_KINDS.includes(kind) || !/^[0-9a-f-]{36}$/i.test(String(id))) return { ok: false };
  const ad = supabaseAdmin();
  let path = null, link = null, ok = false, title = '', subjectId = null;
  if (kind === 'lesson-pdf' || kind === 'lesson-sol') {
    const { data: l } = await ad.from('lessons').select('id, title, subject_id, pdf_path, solution_path').eq('id', id).maybeSingle();
    const { data: lv } = await ad.from('lesson_videos').select('pdf_url, solution_pdf_url').eq('lesson_id', id).maybeSingle();
    path = kind === 'lesson-pdf' ? l?.pdf_path : l?.solution_path;
    link = kind === 'lesson-pdf' ? lv?.pdf_url : lv?.solution_pdf_url;
    title = l ? `${l.title}${kind === 'lesson-sol' ? ' · Solution' : ''}` : '';
    subjectId = l?.subject_id;
    ok = !!l && ((await canViewLesson(userId, l.id)) || (await managerLessonOk(userId, l.id)));
  } else if (kind === 'review') {
    const { data: r } = await ad.from('reviews').select('title, subject_id, pdf_path').eq('id', id).maybeSingle();
    const { data: rv } = await ad.from('review_videos').select('pdf_url').eq('review_id', id).maybeSingle();
    path = r?.pdf_path; link = rv?.pdf_url; title = r?.title || ''; subjectId = r?.subject_id;
    ok = !!r && (await canViewReview(userId, id));
  } else if (kind === 'item') {
    const { data: it } = await ad.from('content_items').select('id, kind, title, file_path, lesson_id, review_id, material_id').eq('id', id).maybeSingle();
    if (!it || !PDF_ITEM_KINDS.includes(it.kind)) return { ok: false };
    const { data: il } = await ad.from('content_item_links').select('url').eq('item_id', id).maybeSingle();
    const parent = it.lesson_id ? await ad.from('lessons').select('title, subject_id').eq('id', it.lesson_id).maybeSingle()
      : it.review_id ? await ad.from('reviews').select('title, subject_id').eq('id', it.review_id).maybeSingle()
        : await ad.from('materials').select('title, subject_id').eq('id', it.material_id).maybeSingle();
    path = it.file_path; link = il?.url; subjectId = parent.data?.subject_id || null;
    title = [parent.data?.title, it.title].filter(Boolean).join(' · ');
    ok = !!subjectId && (await canViewItem(userId, id));
  } else {
    const { data: m } = await ad.from('materials').select('title, subject_id, file_path').eq('id', id).maybeSingle();
    const { data: ml } = await ad.from('material_links').select('file_url').eq('material_id', id).maybeSingle();
    path = m?.file_path; link = ml?.file_url; title = m?.title || ''; subjectId = m?.subject_id;
    ok = !!m && (await hasSubjectAccess(userId, m.subject_id));
  }
  const driveId = link ? parseDriveFile(link) : null;
  if (!driveId && !path) ok = false;
  return { ok, bucket: 'content', path, driveId, title, subjectId };
}

// the admin assistant's one view of a lesson (switched on by the admin): its PDF opens while the 3-hour window
// that started when he opened the lesson is still running
async function managerLessonOk(userId, lessonId) {
  const ad = supabaseAdmin();
  const [{ data: p }, { data: mp }, { data: v }] = await Promise.all([
    ad.from('profiles').select('role, blocked').eq('id', userId).maybeSingle(),
    ad.from('manager_perms').select('perms').eq('staff_id', userId).maybeSingle(),
    ad.from('manager_lesson_views').select('first_at').eq('staff_id', userId).eq('lesson_id', lessonId).maybeSingle(),
  ]);
  if (p?.role !== 'manager' || p.blocked || mp?.perms?.lesson_view !== true || !v?.first_at) return false;
  return Date.now() <= new Date(v.first_at).getTime() + 3 * 3600 * 1000;
}

// the watermark on every page a student reads and every video: the student code only
export function readerMark(profile) {
  return String(profile?.student_code || '').trim() || 'BoUdy Academy';
}
