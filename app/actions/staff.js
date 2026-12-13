'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { parseVideoUrl, parseDriveFile, driveFileUrl } from '@/lib/video';
import { requireTeacher, requireAdmin } from '@/lib/auth';
import { STAFF_KINDS, TEAM_ROLES } from '@/lib/roles';
import { managerRequest } from '@/lib/requests';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { parseChapters } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const num = (fd, k) => { const n = Number(fd.get(k)); return Number.isFinite(n) ? n : 0; };
const path = (fd, k) => { const p = str(fd, k, 500); return p && !p.includes('..') ? p : null; };

// ---------- subjects, prices, discounts ----------
export async function saveSubject(_p, fd) {
  const { sb, user, profile } = await requireAdmin(); // only the admin adds, edits and assigns subjects
  const id = str(fd, 'id');
  const row = {
    name: str(fd, 'name', 120), name_en: str(fd, 'name_en', 120) || null, code: str(fd, 'code', 20) || null,
    university_id: str(fd, 'university_id'), color: /^#[0-9a-f]{6}$/i.test(str(fd, 'color')) ? str(fd, 'color') : '#023344',
    month_price: Math.max(0, num(fd, 'month_price')), term_months: Math.min(12, Math.max(1, Math.round(num(fd, 'term_months')) || 4)),
    term_discount: Math.min(90, Math.max(0, Math.round(num(fd, 'term_discount')))), published: fd.get('published') === 'on',
    discount_on: fd.get('discount_on') === 'on', discount_price: str(fd, 'discount_price', 12) ? Math.max(0, num(fd, 'discount_price')) : null,
  };
  if (row.discount_on && !(row.discount_price !== null && row.discount_price < row.month_price)) return { error: 'The discounted price must be lower than the course price.' };
  if (!paymentsEnabled()) { delete row.term_months; delete row.term_discount; } // month_price stays: shown to students as the course price (display only)
  if (!row.name || !row.university_id) return { error: 'Enter a course name and choose a track.' };
  const teacher = profile.role === 'admin' && str(fd, 'teacher_id') ? str(fd, 'teacher_id') : user.id;
  const res = id ? await sb.from('subjects').update({ ...row, ...(profile.role === 'admin' ? { teacher_id: teacher } : {}) }).eq('id', id).select('id').single()
    : await sb.from('subjects').insert({ ...row, teacher_id: teacher }).select('id').single();
  if (res.error) return { error: 'Could not save: ' + res.error.message };
  // the chosen teacher works on this subject (also listed under Team)
  if (teacher !== user.id) await sb.from('staff_subjects').upsert({ staff_id: teacher, subject_id: res.data.id }, { onConflict: 'staff_id,subject_id', ignoreDuplicates: true });
  revalidatePath('/staff', 'layout');
  redirect('/staff/subjects?ok=' + (id ? 'edit' : 'new'));
}

export async function deleteSubject(fd) {
  const { sb } = await requireAdmin();
  await sb.from('subjects').delete().eq('id', str(fd, 'id'));
  revalidatePath('/staff', 'layout');
  redirect('/staff/subjects');
}

// a file link must be a Google Drive file (or empty); stored in its clean form
function driveField(fd, k) {
  const raw = str(fd, k, 500);
  if (!raw) return { url: null };
  const id = parseDriveFile(raw);
  return id ? { url: driveFileUrl(id) } : { error: true };
}

// ---------- lessons, reviews, books ----------
// a video link must be YouTube or Google Drive (or empty)
function videoField(fd, k) {
  const raw = str(fd, k, 500);
  if (!raw) return { url: null };
  return parseVideoUrl(raw) ? { url: raw } : { error: true };
}

export async function saveLesson(_p, fd) {
  const { sb } = await requireTeacher();
  const id = str(fd, 'id');
  const subject_id = str(fd, 'subject_id');
  const title = str(fd, 'title', 200);
  if (!subject_id) return { error: 'Choose a course.' };
  if (!title) return { error: 'Enter a lesson title.' };
  const video = videoField(fd, 'video_url'), sol = videoField(fd, 'solution_url');
  if (video.error) return { error: 'The lesson video must be a YouTube or Google Drive link.' };
  if (sol.error) return { error: 'The solution video must be a YouTube or Google Drive link.' };
  const pdf = driveField(fd, 'pdf_url'), solPdf = driveField(fd, 'solution_pdf_url');
  if (pdf.error || solPdf.error) return { error: 'The PDF must be a Google Drive file link.' };
  const bunny = str(fd, 'bunny_video_id', 80) || null;
  if (!video.url && !bunny && !id) return { error: 'Add the lesson video link.' };
  const row = {
    subject_id, title, description: str(fd, 'description', 500) || null,
    duration_min: Math.round(num(fd, 'duration_min')) || null,
    chapters: parseChapters(fd.get('chapters')), free_preview: fd.get('free_preview') === 'on',
  };
  for (const [k, col] of [['pdf_path', 'pdf_path'], ['solution_path', 'solution_path']]) { const v = path(fd, k); if (v) row[col] = v; }
  if (bunny) row.bunny_video_id = bunny;
  let lessonId = id;
  if (id) {
    const { error } = await sb.from('lessons').update(row).eq('id', id);
    if (error) return { error: 'Could not save: ' + error.message };
  } else {
    const { data: last } = await sb.from('lessons').select('position').eq('subject_id', subject_id).order('position', { ascending: false }).limit(1);
    const { data, error } = await sb.from('lessons').insert({ ...row, position: (last?.[0]?.position || 0) + 1 }).select('id').single();
    if (error) return { error: 'Could not save: ' + error.message };
    lessonId = data.id;
  }
  const { error: vErr } = await sb.from('lesson_videos').upsert({ lesson_id: lessonId, video_url: video.url, solution_url: sol.url, pdf_url: pdf.url, solution_pdf_url: solPdf.url });
  if (vErr) return { error: 'Lesson saved, but the link was not: ' + vErr.message };
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=${id ? 'edit' : 'lesson'}`);
}

export async function saveReview(_p, fd) {
  const { sb } = await requireTeacher();
  const subject_id = str(fd, 'subject_id');
  const kind = ['quiz', 'mid', 'final'].includes(fd.get('kind')) ? fd.get('kind') : 'quiz';
  const title = str(fd, 'title', 200);
  if (!title) return { error: 'Enter a review title.' };
  const video = videoField(fd, 'video_url');
  if (video.error) return { error: 'The video must be a YouTube or Google Drive link.' };
  const pdf = driveField(fd, 'pdf_url');
  if (pdf.error) return { error: 'The PDF must be a Google Drive file link.' };
  if (!video.url && !pdf.url && !path(fd, 'pdf_path')) return { error: 'Add a video link or a PDF link.' };
  const { data, error } = await sb.from('reviews').insert({ subject_id, kind, title, pdf_path: path(fd, 'pdf_path') }).select('id').single();
  if (error) return { error: 'Could not save: ' + error.message };
  if (video.url || pdf.url) await sb.from('review_videos').insert({ review_id: data.id, video_url: video.url, pdf_url: pdf.url });
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=review`);
}

export async function saveMaterial(_p, fd) {
  const { sb } = await requireTeacher();
  const kind = fd.get('kind') === 'bank' ? 'bank' : 'book';
  const title = str(fd, 'title', 200);
  const link = driveField(fd, 'file_url');
  if (link.error) return { error: 'The link must be a Google Drive file.' };
  if (!title || (!link.url && !path(fd, 'file_path'))) return { error: 'Enter a title and the file link.' };
  const subject_id = str(fd, 'subject_id');
  const { data, error } = await sb.from('materials').insert({ subject_id, kind, title, file_path: path(fd, 'file_path') }).select('id').single();
  if (error) return { error: 'Could not save: ' + error.message };
  if (link.url) await sb.from('material_links').insert({ material_id: data.id, file_url: link.url });
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=material`);
}

export async function deleteItem(fd) {
  const { sb } = await requireTeacher();
  const table = { lesson: 'lessons', review: 'reviews', material: 'materials' }[fd.get('type')];
  if (table) await sb.from(table).delete().eq('id', str(fd, 'id'));
  revalidatePath('/staff', 'layout');
}

export async function moveLesson(fd) {
  const { sb } = await requireTeacher();
  const id = str(fd, 'id'), dir = fd.get('dir') === 'up' ? -1 : 1;
  const { data: l } = await sb.from('lessons').select('id, subject_id, position').eq('id', id).single();
  if (!l) return;
  const { data: all } = await sb.from('lessons').select('id, position').eq('subject_id', l.subject_id).order('position');
  const i = all.findIndex((x) => x.id === id), j = i + dir;
  if (j < 0 || j >= all.length) return;
  await sb.from('lessons').update({ position: all[j].position }).eq('id', all[i].id);
  await sb.from('lessons').update({ position: all[i].position }).eq('id', all[j].id);
  revalidatePath('/staff', 'layout');
}

// ---------- students: block, open / lock ----------
// full ban: the admin only. A banned student cannot open any page of the site (checked on every page and in the database)
export async function setBlocked(fd) {
  if (await managerRequest('setBlocked', fd)) return;
  const { sb } = await requireAdmin();
  await sb.from('profiles').update({ blocked: fd.get('blocked') === 'true' }).eq('id', str(fd, 'student_id')).eq('role', 'student');
  revalidatePath('/staff/students');
}

// Access has two levels for each student:
//   subject row (lesson_id null): 'open' = may enter the subject, 'all' = subject and every lecture, 'locked' = closed
//   lecture rows: 'open' / 'locked' for one lecture inside an opened subject
// Everything is also checked again in the database (row level security + can_view_lesson).
const SUBJECT_STATES = ['open', 'all', 'locked'];

// make sure these students can enter the subject (used when a lecture is opened for them)
async function ensureEntry(sb, subject_id, ids) {
  if (!ids.length) return null;
  const { data: rows, error } = await sb.from('access_overrides').select('student_id, state')
    .eq('subject_id', subject_id).is('lesson_id', null).in('student_id', ids);
  if (error) return error;
  const ok = new Set((rows || []).filter((r) => r.state === 'open' || r.state === 'all').map((r) => r.student_id));
  const need = ids.filter((id) => !ok.has(id));
  if (!need.length) return null;
  const del = await sb.from('access_overrides').delete().eq('subject_id', subject_id).is('lesson_id', null).in('student_id', need);
  if (del.error) return del.error;
  const ins = await sb.from('access_overrides').insert(need.map((student_id) => ({ student_id, subject_id, lesson_id: null, state: 'open' })));
  return ins.error || null;
}

async function setSubjectRows(sb, subject_id, ids, state, clearLessons) {
  let del = sb.from('access_overrides').delete().eq('subject_id', subject_id).in('student_id', ids);
  if (!clearLessons) del = del.is('lesson_id', null);
  const d = await del;
  if (d.error) return d.error;
  if (!state) return null;
  const ins = await sb.from('access_overrides').insert(ids.map((student_id) => ({ student_id, subject_id, lesson_id: null, state })));
  return ins.error || null;
}

async function setLessonRows(sb, subject_id, ids, lessonIds, state) {
  const d = await sb.from('access_overrides').delete().eq('subject_id', subject_id).in('student_id', ids).in('lesson_id', lessonIds);
  if (d.error) return d.error;
  const rows = ids.flatMap((student_id) => lessonIds.map((lesson_id) => ({ student_id, subject_id, lesson_id, state })));
  const ins = await sb.from('access_overrides').insert(rows);
  return ins.error || null;
}

// one student, from the students page or the subject page
export async function setOverride(fd) {
  if (await managerRequest('setOverride', fd)) return;
  const { sb } = await requireTeacher();
  const student_id = str(fd, 'student_id'), subject_id = str(fd, 'subject_id');
  // only the subject's own teacher (or the admin) may change access to it (checked again in the database)
  const { data: own } = await sb.rpc('owns_subject', { sid: subject_id });
  if (own !== true) return;
  const lesson_id = str(fd, 'lesson_id') || null;
  const state = String(fd.get('state') || '');
  if (lesson_id) {
    const { data: l } = await sb.from('lessons').select('id').eq('id', lesson_id).eq('subject_id', subject_id).maybeSingle();
    if (!l) return;
    if (state === 'open') await ensureEntry(sb, subject_id, [student_id]);
    if (state === 'open' || state === 'locked') await setLessonRows(sb, subject_id, [student_id], [lesson_id], state);
    else await sb.from('access_overrides').delete().eq('student_id', student_id).eq('lesson_id', lesson_id);
  } else {
    const st = SUBJECT_STATES.includes(state) ? state : '';
    // "all lectures" replaces any single-lecture settings; opening or locking the subject keeps them for later
    await setSubjectRows(sb, subject_id, [student_id], st, st === 'all');
  }
  revalidatePath('/staff', 'layout');
}

// Many students by their email (separated by spaces, commas or new lines).
// scope: subject = entering the subject; some = chosen lectures; all = every lecture.
// The student must already have an account with that email, so nobody can claim access by signing up with someone else's email.
export async function setAccessByEmail(_p, fd) {
  const asked = await managerRequest('setAccessByEmail', fd);
  if (asked) return asked;
  const { sb } = await requireTeacher();
  const subject_id = str(fd, 'subject_id');
  const action = fd.get('action') === 'lock' ? 'lock' : 'open';
  const scope = ['some', 'all'].includes(fd.get('scope')) ? fd.get('scope') : 'subject';
  const emails = [...new Set(String(fd.get('emails') || '').toLowerCase().split(/[\s,;،]+/)
    .map((e) => e.trim()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].slice(0, 200);
  if (!subject_id) return { error: 'Choose a course.' };
  if (!emails.length) return { error: 'Enter at least one student email.' };
  const { data: own } = await sb.rpc('owns_subject', { sid: subject_id });
  if (own !== true) return { error: 'This course is not assigned to you.' };
  let lessonIds = [];
  if (scope === 'some') {
    const want = [...new Set(fd.getAll('lesson_id').map(String))].slice(0, 300);
    if (!want.length) return { error: 'Select at least one lecture.' };
    const { data: ls, error: le } = await sb.from('lessons').select('id').eq('subject_id', subject_id).in('id', want);
    if (le) return { error: 'Something went wrong. Please try again.' };
    lessonIds = (ls || []).map((x) => x.id);
    if (lessonIds.length !== want.length) return { error: 'A selected lecture is not part of this course.' };
  }
  // the lookup runs with full rights: a teacher may open a course for a student they cannot see yet
  const { data: found, error: fe } = await supabaseAdmin().from('profiles').select('id, email').eq('role', 'student').in('email', emails);
  if (fe) return { error: 'Something went wrong. Please try again.' };
  const ids = (found || []).map((x) => x.id);
  let err = null;
  if (ids.length) {
    if (scope === 'subject' && action === 'open') {
      err = await ensureEntry(sb, subject_id, ids); // keeps "all lectures" if it was set
    } else if (scope === 'subject') {
      err = await setSubjectRows(sb, subject_id, ids, 'locked', false); // lecture settings kept for when you reopen
    } else if (scope === 'all') {
      err = await setSubjectRows(sb, subject_id, ids, action === 'open' ? 'all' : 'open', true);
    } else {
      if (action === 'open') err = await ensureEntry(sb, subject_id, ids);
      if (!err) err = await setLessonRows(sb, subject_id, ids, lessonIds, action === 'open' ? 'open' : 'locked');
    }
  }
  if (err) return { error: 'Could not save: ' + err.message };
  const have = new Set((found || []).map((x) => x.email));
  const missing = emails.filter((e) => !have.has(e));
  revalidatePath('/staff', 'layout');
  const n = ids.length;
  const msg = {
    'subject-open': `Course opened for ${n} student(s). Lectures are unlocked separately.`,
    'subject-lock': `Course locked for ${n} student(s).`,
    'all-open': `All lectures opened for ${n} student(s).`,
    'all-lock': `All lectures locked for ${n} student(s). Course access is kept.`,
    'some-open': `${lessonIds.length} lecture(s) opened for ${n} student(s).`,
    'some-lock': `${lessonIds.length} lecture(s) locked for ${n} student(s).`,
  }[`${scope}-${action}`];
  return { ok: n ? msg : '', missing };
}

// ---------- payments (Vodafone Cash / InstaPay) ----------
export async function savePaySettings(_p, fd) {
  const { sb, user } = await requireTeacher();
  if (!paymentsEnabled()) return { error: 'Payments are disabled.' };
  const vodafone_cash = str(fd, 'vodafone_cash', 20).replace(/[^\d]/g, '') || null;
  const instapay = str(fd, 'instapay', 80) || null;
  const note = str(fd, 'note', 300) || null;
  if (vodafone_cash && !/^01\d{9}$/.test(vodafone_cash)) return { error: 'The Vodafone Cash number must be 11 digits starting with 01.' };
  if (!vodafone_cash && !instapay) return { error: 'Enter a Vodafone Cash number or an InstaPay address.' };
  const { error } = await sb.from('pay_settings').upsert({ teacher_id: user.id, vodafone_cash, instapay, note, updated_at: new Date().toISOString() });
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath('/staff/payments');
  return { ok: 'Saved.' };
}

// approve / reject run inside the database and check there that this is the subject's own teacher
export async function approvePayment(fd) {
  const { sb } = await requireTeacher();
  if (!paymentsEnabled()) return;
  await sb.rpc('approve_payment', { p_payment: str(fd, 'id') });
  revalidatePath('/staff', 'layout');
}
export async function rejectPayment(fd) {
  const { sb } = await requireTeacher();
  if (!paymentsEnabled()) return;
  await sb.rpc('reject_payment', { p_payment: str(fd, 'id'), p_note: str(fd, 'note', 300) });
  revalidatePath('/staff', 'layout');
}

// ---------- questions ----------
// old one-shot questions are read-only now: answers go through the chats
export async function answerQuestion(_p, fd) {
  return { error: 'Questions are now handled in Chats.' };
}

// ---------- universities ----------
export async function addUniversity(fd) {
  const { sb } = await requireAdmin();
  const name = str(fd, 'name', 120);
  if (name) await sb.from('universities').insert({ name, short: str(fd, 'short', 30) || null });
  revalidatePath('/staff/universities');
}
export async function deleteUniversity(fd) {
  const { sb } = await requireAdmin();
  await sb.from('universities').delete().eq('id', str(fd, 'id')).neq('kind', 'school'); // the high-school row stays
  revalidatePath('/staff/universities');
}

// ---------- teachers (admin only) ----------
export async function createTeacher(_p, fd) {
  await requireAdmin();
  const email = str(fd, 'email', 200).toLowerCase(), full_name = str(fd, 'full_name', 120);
  const phone = str(fd, 'phone', 20).replace(/[^\d]/g, ''), password = String(fd.get('password') || '');
  if (!email.includes('@') || full_name.length < 3 || password.length < 10) return { error: 'A name, an email and a password of at least 10 characters are required.' };
  const ad = supabaseAdmin();
  const { data, error } = await ad.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name, phone } });
  if (error) return { error: 'Could not create: ' + error.message };
  await ad.from('profiles').update({ role: 'teacher' }).eq('id', data.user.id);
  revalidatePath('/staff/teachers');
  return { ok: `Account created for ${full_name}. Share the email and temporary password privately and ask them to change it.` };
}
export async function setTeacherActive(fd) {
  await requireAdmin();
  await supabaseAdmin().from('profiles').update({ blocked: fd.get('blocked') === 'true' }).eq('id', str(fd, 'id')).eq('role', 'teacher');
  revalidatePath('/staff/teachers');
}


// ---------- team (admin only): add by email, job, subjects, suspend ----------
export async function saveStaff(_p, fd) {
  const { sb, user } = await requireAdmin();
  const kind = STAFF_KINDS.find((k) => k.v === fd.get('kind'));
  if (!kind) return { error: 'Choose a role.' };
  const editId = str(fd, 'id', 60);
  const email = str(fd, 'email', 200).toLowerCase();
  const ad = supabaseAdmin();
  let target;
  if (editId) {
    const { data } = await sb.from('profiles').select('id, role, full_name').eq('id', editId).single();
    target = data;
  } else {
    if (!email.includes('@')) return { error: 'Enter a valid email.' };
    const { data } = await ad.from('profiles').select('id, role, full_name').eq('email', email).maybeSingle();
    target = data;
    if (!target) {
      // no account yet: make one with a temporary password (the admin sends it to the person)
      const full_name = str(fd, 'full_name', 120), password = String(fd.get('password') || '');
      const phone = str(fd, 'phone', 20).replace(/[^\d]/g, '');
      if (full_name.length < 3 || password.length < 10) return { error: 'No account uses this email. Open "Create the account" and enter a name and a temporary password (min. 10).' };
      const { data: made, error } = await ad.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name, phone } });
      if (error) return { error: 'Could not create the account: ' + error.message };
      target = { id: made.user.id, role: 'student', full_name };
    }
  }
  if (!target) return { error: 'Account not found.' };
  if (target.role === 'admin' || target.id === user.id) return { error: 'This is the admin account.' };
  const science = !!kind.science;
  const rawPhone = str(fd, 'phone', 20);
  let staffPhone = rawPhone.replace(/[^\d]/g, '');
  if (staffPhone.startsWith('20') && staffPhone.length === 12) staffPhone = '0' + staffPhone.slice(2);
  if (rawPhone && !/^01[0125]\d{8}$/.test(staffPhone)) return { error: 'Enter an Egyptian mobile number (11 digits starting with 01), or leave it empty.' };
  const patch = { role: kind.role, staff_track: kind.track };
  if (staffPhone) patch.phone = staffPhone;
  const up = await sb.from('profiles').update(patch).eq('id', target.id);
  if (up.error) return { error: up.error.code === '23505' ? 'This mobile number is already used by another account.' : 'Could not save: ' + up.error.message };
  // exactly the subjects the admin ticked (a teacher only subjects of their own track)
  const { data: subs } = await sb.from('subjects').select('id, universities(kind)');
  const allowed = new Set((subs || []).filter((s) => kind.role === 'assistant' || (s.universities?.kind === 'school' ? 'school' : 'uni') === kind.track).map((s) => s.id));
  const chosen = science ? fd.getAll('subjects').map(String).filter((id) => allowed.has(id)) : [];
  const del = await sb.from('staff_subjects').delete().eq('staff_id', target.id);
  if (del.error) return { error: 'Could not save: ' + del.error.message };
  if (chosen.length) {
    const ins = await sb.from('staff_subjects').insert(chosen.map((subject_id) => ({ staff_id: target.id, subject_id })));
    if (ins.error) return { error: 'Could not save: ' + ins.error.message };
  }
  revalidatePath('/staff/team');
  const was = !editId && target.role === 'student' ? ' This was a student account and is now a team account.' : '';
  return { ok: `Saved: ${target.full_name || email} is now ${kind.label}.${was}` };
}

export async function setStaffActive(fd) {
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (id === user.id) return;
  await sb.from('profiles').update({ blocked: fd.get('blocked') === 'true' }).eq('id', id).in('role', TEAM_ROLES);
  revalidatePath('/staff/team');
}

export async function removeStaff(fd) {
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (id === user.id) return;
  await sb.from('staff_subjects').delete().eq('staff_id', id);
  await sb.from('staff_permissions').delete().eq('staff_id', id);
  await sb.from('profiles').update({ role: 'student', staff_track: null }).eq('id', id).in('role', TEAM_ROLES);
  revalidatePath('/staff/team');
}
