import { NextResponse } from 'next/server';
import { getMe } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { canViewLesson, hasSubjectAccess } from '@/lib/access';
import { parseDriveFile, driveFileUrl } from '@/lib/video';
import { READER_KINDS } from '@/lib/files';

// Every PDF / book / photo goes through here. After the access check the student gets either
// the Google Drive link the teacher saved, or a 10-minute link to the file in the private bucket.
export async function GET(_req, { params }) {
  if (!/^[0-9a-f-]{36}$/i.test(String((await params).id))) return new NextResponse('Not found', { status: 404 });
  const { kind, id } = await params;
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return new NextResponse('Not found', { status: 404 });
  // students read course files inside the site (PDF reader with their code on every page), never as a download
  if (profile.role === 'student' && READER_KINDS.includes(kind)) {
    return NextResponse.redirect(new URL(`/read/${kind}/${encodeURIComponent(id)}`, _req.url), { headers: { 'Cache-Control': 'no-store' } });
  }
  const ad = supabaseAdmin();
  const admin = profile.role === 'admin';
  let bucket = 'content', path = null, ok = false, link = null;

  if (kind === 'lesson-pdf' || kind === 'lesson-sol') {
    const { data: l } = await ad.from('lessons').select('id, pdf_path, solution_path').eq('id', id).single();
    const { data: lv } = await ad.from('lesson_videos').select('pdf_url, solution_pdf_url').eq('lesson_id', id).maybeSingle();
    path = kind === 'lesson-pdf' ? l?.pdf_path : l?.solution_path;
    link = kind === 'lesson-pdf' ? lv?.pdf_url : lv?.solution_pdf_url;
    ok = !!l && (await canViewLesson(user.id, l.id));
  } else if (kind === 'review') {
    const { data: r } = await ad.from('reviews').select('subject_id, pdf_path').eq('id', id).single();
    const { data: rv } = await ad.from('review_videos').select('pdf_url').eq('review_id', id).maybeSingle();
    path = r?.pdf_path; link = rv?.pdf_url; ok = !!r && (await hasSubjectAccess(user.id, r.subject_id));
  } else if (kind === 'material') {
    const { data: m } = await ad.from('materials').select('subject_id, file_path').eq('id', id).single();
    const { data: ml } = await ad.from('material_links').select('file_url').eq('material_id', id).maybeSingle();
    path = m?.file_path; link = ml?.file_url; ok = !!m && (await hasSubjectAccess(user.id, m.subject_id));
  } else if (kind === 'question') {
    const { data: q } = await ad.from('questions').select('student_id, image_path').eq('id', id).single();
    bucket = 'questions'; path = q?.image_path; ok = !!q && (admin || q.student_id === user.id);
  } else if (kind === 'answer') {
    const { data: a } = await ad.from('answers').select('media_path, questions(student_id)').eq('id', id).single();
    bucket = 'answers'; path = a?.media_path; ok = !!a && (admin || a.questions?.student_id === user.id);
  } else if (kind === 'receipt') {
    // transfer screenshot: the student who sent it, or the subject's own teacher / the admin
    const { data: p } = await ad.from('payments').select('student_id, receipt_path, subjects(teacher_id)').eq('id', id).single();
    bucket = 'receipts'; path = p?.receipt_path;
    ok = !!p && (p.student_id === user.id || admin || (profile.role === 'teacher' && p.subjects?.teacher_id === user.id));
  } else if (kind === 'chat') {
    // chat photo / voice note: read with the user's own rights, so the database decides who may see it
    const { data: m } = await sb.from('chat_messages').select('file_path').eq('id', id).maybeSingle();
    // a team reply in the student's own "request to open" chat: read through the database's own check
    const own = m?.file_path ? null : (await sb.rpc('my_chat_file', { p_msg: id })).data;
    bucket = 'chats'; path = m?.file_path || (typeof own === 'string' ? own : null); ok = !!path;
  } else if (kind === 'submission') {
    // a homework hand-in file: read with the user's own rights (the student, the course's teacher or a grader)
    const { data: s0 } = await sb.from('lesson_submissions').select('files, files_removed_at').eq('id', id).maybeSingle();
    // round 32: the files of a graded hand-in are deleted from the server
    const s = s0?.files_removed_at ? null : s0;
    const i = Number(new URL(_req.url).searchParams.get('i') || 0);
    bucket = 'submissions'; path = Number.isInteger(i) && i >= 0 ? s?.files?.[i] : null; ok = !!path;
  } else if (kind === 'task') {
    // a file handed in for a task: the person it was given to, the one who gave the task (to review it), or an admin
    const { data: tk } = await ad.from('staff_tasks').select('assignee, created_by, proof_path').eq('id', id).maybeSingle();
    bucket = 'task-files'; path = tk?.proof_path; ok = !!tk && (admin || tk.assignee === user.id || tk.created_by === user.id);
  } else if (kind === 'avatar') {
    // profile photo: read with the user's own rights, so only the person, the admin,
    // and team members who work with that student get it
    {
      const { data: p } = await sb.from('profiles').select('avatar_path').eq('id', id).maybeSingle();
      bucket = 'avatars'; path = p?.avatar_path; ok = !!path;
    }
    if (ok) {
      const { data, error } = await ad.storage.from('avatars').createSignedUrl(path, 900);
      if (error || !data?.signedUrl) return new NextResponse('Not found', { status: 404 });
      return NextResponse.redirect(data.signedUrl, { headers: { 'Cache-Control': 'private, max-age=600' } });
    }
  }
  if (!ok) return new NextResponse('Not found', { status: 404 });
  const driveId = link ? parseDriveFile(link) : null;
  if (driveId) return NextResponse.redirect(driveFileUrl(driveId), { headers: { 'Cache-Control': 'no-store' } });
  if (!path) return new NextResponse('Not found', { status: 404 });
  const { data, error } = await ad.storage.from(bucket).createSignedUrl(path, 600);
  if (error || !data?.signedUrl) return new NextResponse('Not found', { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { 'Cache-Control': 'no-store' } });
}
