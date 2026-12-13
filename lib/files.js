import 'server-only';
import { supabaseAdmin } from './supabase/admin';
import { canViewLesson, hasSubjectAccess } from './access';
import { parseDriveFile } from './video';

// course files that students read inside the site (PDF reader), never download
export const READER_KINDS = ['lesson-pdf', 'lesson-sol', 'review', 'material'];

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
    ok = !!l && (await canViewLesson(userId, l.id));
  } else if (kind === 'review') {
    const { data: r } = await ad.from('reviews').select('title, subject_id, pdf_path').eq('id', id).maybeSingle();
    const { data: rv } = await ad.from('review_videos').select('pdf_url').eq('review_id', id).maybeSingle();
    path = r?.pdf_path; link = rv?.pdf_url; title = r?.title || ''; subjectId = r?.subject_id;
    ok = !!r && (await hasSubjectAccess(userId, r.subject_id));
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

// "BA7K2Q9X · bo***@gmail.com" (the watermark on every page a student reads)
export function readerMark(profile) {
  const e = String(profile?.email || '');
  const [u, d] = e.split('@');
  const em = u && d ? `${u.slice(0, 2)}***@${d}` : '';
  const parts = String(profile?.full_name || '').trim().split(/\s+/).filter(Boolean);
  const nm = parts.length ? (parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1].slice(0, 1)}.` : parts[0]).slice(0, 24) : '';
  return [profile?.student_code, nm, em].filter(Boolean).join(' · ');
}
