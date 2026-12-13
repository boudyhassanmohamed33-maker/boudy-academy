'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { parseVideoUrl, parseDriveFile, driveFileUrl } from '@/lib/video';
import { requireStaff, requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { parseChapters } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const num = (fd, k) => { const n = Number(fd.get(k)); return Number.isFinite(n) ? n : 0; };
const path = (fd, k) => { const p = str(fd, k, 500); return p && !p.includes('..') ? p : null; };

// ---------- subjects, prices, discounts ----------
export async function saveSubject(_p, fd) {
  const { sb, user, profile } = await requireStaff();
  const id = str(fd, 'id');
  const row = {
    name: str(fd, 'name', 120), name_en: str(fd, 'name_en', 120) || null, code: str(fd, 'code', 20) || null,
    university_id: str(fd, 'university_id'), color: /^#[0-9a-f]{6}$/i.test(str(fd, 'color')) ? str(fd, 'color') : '#023344',
    month_price: Math.max(0, num(fd, 'month_price')), term_months: Math.min(12, Math.max(1, Math.round(num(fd, 'term_months')) || 4)),
    term_discount: Math.min(90, Math.max(0, Math.round(num(fd, 'term_discount')))), published: fd.get('published') === 'on',
  };
  if (!paymentsEnabled()) { delete row.term_months; delete row.term_discount; } // month_price stays: shown to students as the course price (display only)
  if (!row.name || !row.university_id) return { error: 'اكتب اسم المادة واختار الجامعة.' };
  const teacher = profile.role === 'admin' && str(fd, 'teacher_id') ? str(fd, 'teacher_id') : user.id;
  const res = id ? await sb.from('subjects').update({ ...row, ...(profile.role === 'admin' ? { teacher_id: teacher } : {}) }).eq('id', id)
    : await sb.from('subjects').insert({ ...row, teacher_id: teacher });
  if (res.error) return { error: 'ما اتحفظش: ' + res.error.message };
  revalidatePath('/staff', 'layout');
  redirect('/staff/subjects?ok=' + (id ? 'edit' : 'new'));
}

export async function deleteSubject(fd) {
  const { sb } = await requireStaff();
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
  const { sb } = await requireStaff();
  const id = str(fd, 'id');
  const subject_id = str(fd, 'subject_id');
  const title = str(fd, 'title', 200);
  if (!subject_id) return { error: 'اختار المادة.' };
  if (!title) return { error: 'اكتب عنوان الحصة.' };
  const video = videoField(fd, 'video_url'), sol = videoField(fd, 'solution_url');
  if (video.error) return { error: 'لينك فيديو الحصة لازم يكون من يوتيوب أو جوجل درايف.' };
  if (sol.error) return { error: 'لينك فيديو الحل لازم يكون من يوتيوب أو جوجل درايف.' };
  const pdf = driveField(fd, 'pdf_url'), solPdf = driveField(fd, 'solution_pdf_url');
  if (pdf.error || solPdf.error) return { error: 'لينك الـPDF لازم يكون ملف على جوجل درايف.' };
  const bunny = str(fd, 'bunny_video_id', 80) || null;
  if (!video.url && !bunny && !id) return { error: 'حط لينك فيديو الحصة.' };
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
    if (error) return { error: 'ما اتحفظتش: ' + error.message };
  } else {
    const { data: last } = await sb.from('lessons').select('position').eq('subject_id', subject_id).order('position', { ascending: false }).limit(1);
    const { data, error } = await sb.from('lessons').insert({ ...row, position: (last?.[0]?.position || 0) + 1 }).select('id').single();
    if (error) return { error: 'ما اتحفظتش: ' + error.message };
    lessonId = data.id;
  }
  const { error: vErr } = await sb.from('lesson_videos').upsert({ lesson_id: lessonId, video_url: video.url, solution_url: sol.url, pdf_url: pdf.url, solution_pdf_url: solPdf.url });
  if (vErr) return { error: 'الحصة اتحفظت بس اللينك ما اتحفظش: ' + vErr.message };
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=${id ? 'edit' : 'lesson'}`);
}

export async function saveReview(_p, fd) {
  const { sb } = await requireStaff();
  const subject_id = str(fd, 'subject_id');
  const kind = ['quiz', 'mid', 'final'].includes(fd.get('kind')) ? fd.get('kind') : 'quiz';
  const title = str(fd, 'title', 200);
  if (!title) return { error: 'اكتب عنوان المراجعة.' };
  const video = videoField(fd, 'video_url');
  if (video.error) return { error: 'لينك الفيديو لازم يكون من يوتيوب أو جوجل درايف.' };
  const pdf = driveField(fd, 'pdf_url');
  if (pdf.error) return { error: 'لينك الـPDF لازم يكون ملف على جوجل درايف.' };
  if (!video.url && !pdf.url && !path(fd, 'pdf_path')) return { error: 'حط لينك فيديو أو لينك PDF.' };
  const { data, error } = await sb.from('reviews').insert({ subject_id, kind, title, pdf_path: path(fd, 'pdf_path') }).select('id').single();
  if (error) return { error: 'ما اتحفظتش: ' + error.message };
  if (video.url || pdf.url) await sb.from('review_videos').insert({ review_id: data.id, video_url: video.url, pdf_url: pdf.url });
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=review`);
}

export async function saveMaterial(_p, fd) {
  const { sb } = await requireStaff();
  const kind = fd.get('kind') === 'bank' ? 'bank' : 'book';
  const title = str(fd, 'title', 200);
  const link = driveField(fd, 'file_url');
  if (link.error) return { error: 'اللينك لازم يكون ملف على جوجل درايف.' };
  if (!title || (!link.url && !path(fd, 'file_path'))) return { error: 'اكتب العنوان وحط لينك الملف.' };
  const subject_id = str(fd, 'subject_id');
  const { data, error } = await sb.from('materials').insert({ subject_id, kind, title, file_path: path(fd, 'file_path') }).select('id').single();
  if (error) return { error: 'ما اتحفظش: ' + error.message };
  if (link.url) await sb.from('material_links').insert({ material_id: data.id, file_url: link.url });
  revalidatePath('/staff', 'layout');
  redirect(`/staff/subjects/${subject_id}?ok=material`);
}

export async function deleteItem(fd) {
  const { sb } = await requireStaff();
  const table = { lesson: 'lessons', review: 'reviews', material: 'materials' }[fd.get('type')];
  if (table) await sb.from(table).delete().eq('id', str(fd, 'id'));
  revalidatePath('/staff', 'layout');
}

export async function moveLesson(fd) {
  const { sb } = await requireStaff();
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
export async function setBlocked(fd) {
  const { sb } = await requireStaff();
  await sb.from('profiles').update({ blocked: fd.get('blocked') === 'true' }).eq('id', str(fd, 'student_id')).eq('role', 'student');
  revalidatePath('/staff/students');
}

export async function setOverride(fd) {
  const { sb } = await requireStaff();
  const student_id = str(fd, 'student_id'), subject_id = str(fd, 'subject_id');
  // only the subject's own teacher (or the admin) may change access to it (checked again in the database)
  const { data: own } = await sb.rpc('owns_subject', { sid: subject_id });
  if (own !== true) return;
  const lesson_id = str(fd, 'lesson_id') || null;
  const state = fd.get('state');
  let q = sb.from('access_overrides').delete().eq('student_id', student_id).eq('subject_id', subject_id);
  q = lesson_id ? q.eq('lesson_id', lesson_id) : q.is('lesson_id', null);
  await q;
  if (state === 'open' || state === 'locked') {
    await sb.from('access_overrides').insert({ student_id, subject_id, lesson_id, state });
  }
  revalidatePath('/staff', 'layout');
}

// Open or lock a whole subject for students by their email (one or many, separated by spaces, commas or new lines).
// The student must already have an account with that email, so nobody can claim access by signing up with someone else's email.
export async function setAccessByEmail(_p, fd) {
  const { sb } = await requireStaff();
  const subject_id = str(fd, 'subject_id');
  const action = fd.get('action') === 'lock' ? 'lock' : 'open';
  const emails = [...new Set(String(fd.get('emails') || '').toLowerCase().split(/[\s,;،]+/)
    .map((e) => e.trim()).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)))].slice(0, 200);
  if (!subject_id) return { error: 'اختار المادة.' };
  if (!emails.length) return { error: 'اكتب إيميل طالب واحد على الأقل.' };
  const { data: own } = await sb.rpc('owns_subject', { sid: subject_id });
  if (own !== true) return { error: 'المادة دي مش بتاعتك.' };
  const some = fd.get('scope') === 'some';
  let lessonIds = [];
  if (some) {
    const want = [...new Set(fd.getAll('lesson_id').map(String))].slice(0, 300);
    if (!want.length) return { error: 'علّم على محاضرة واحدة على الأقل، أو اختار «المادة كلها».' };
    const { data: ls, error: le } = await sb.from('lessons').select('id').eq('subject_id', subject_id).in('id', want);
    if (le) return { error: 'حصلت مشكلة، جرّب تاني.' };
    lessonIds = (ls || []).map((x) => x.id);
    if (lessonIds.length !== want.length) return { error: 'في محاضرة مش من المادة دي.' };
  }
  const { data: found, error: fe } = await sb.from('profiles').select('id, email').eq('role', 'student').in('email', emails);
  if (fe) return { error: 'حصلت مشكلة، جرّب تاني.' };
  const ids = (found || []).map((x) => x.id);
  const state = action === 'open' ? 'open' : 'locked';
  if (ids.length && !some) {
    // whole subject: clear every subject and lecture setting for these students, then one subject-level row
    const del = await sb.from('access_overrides').delete().eq('subject_id', subject_id).in('student_id', ids);
    if (del.error) return { error: 'ما اتحفظش: ' + del.error.message };
    const ins = await sb.from('access_overrides').insert(ids.map((student_id) => ({ student_id, subject_id, lesson_id: null, state })));
    if (ins.error) return { error: 'ما اتحفظش: ' + ins.error.message };
  } else if (ids.length) {
    // only the chosen lectures: replace just those lectures' rows; the rest of the subject stays as it is
    const del = await sb.from('access_overrides').delete().eq('subject_id', subject_id).in('student_id', ids).in('lesson_id', lessonIds);
    if (del.error) return { error: 'ما اتحفظش: ' + del.error.message };
    const rows = ids.flatMap((student_id) => lessonIds.map((lesson_id) => ({ student_id, subject_id, lesson_id, state })));
    const ins = await sb.from('access_overrides').insert(rows);
    if (ins.error) return { error: 'ما اتحفظش: ' + ins.error.message };
  }
  const have = new Set((found || []).map((x) => x.email));
  const missing = emails.filter((e) => !have.has(e));
  revalidatePath('/staff/students');
  revalidatePath('/staff/subjects/' + subject_id);
  return {
    ok: !ids.length ? '' : some
      ? `${action === 'open' ? 'اتفتحت' : 'اتقفلت'} ${lessonIds.length} محاضرة لـ${ids.length} طالب ✓`
      : `${action === 'open' ? 'اتفتحت' : 'اتقفلت'} المادة لـ${ids.length} طالب ✓`,
    missing,
  };
}

// ---------- payments (Vodafone Cash / InstaPay) ----------
export async function savePaySettings(_p, fd) {
  const { sb, user } = await requireStaff();
  if (!paymentsEnabled()) return { error: 'الدفع مقفول على الموقع.' };
  const vodafone_cash = str(fd, 'vodafone_cash', 20).replace(/[^\d]/g, '') || null;
  const instapay = str(fd, 'instapay', 80) || null;
  const note = str(fd, 'note', 300) || null;
  if (vodafone_cash && !/^01\d{9}$/.test(vodafone_cash)) return { error: 'رقم فودافون كاش لازم يكون 11 رقم ويبدأ بـ01.' };
  if (!vodafone_cash && !instapay) return { error: 'اكتب رقم فودافون كاش أو عنوان إنستاباي على الأقل.' };
  const { error } = await sb.from('pay_settings').upsert({ teacher_id: user.id, vodafone_cash, instapay, note, updated_at: new Date().toISOString() });
  if (error) return { error: 'ما اتحفظش: ' + error.message };
  revalidatePath('/staff/payments');
  return { ok: 'اتحفظ. الطلبة هيشوفوا الأرقام دي في صفحة المادة.' };
}

// approve / reject run inside the database and check there that this is the subject's own teacher
export async function approvePayment(fd) {
  const { sb } = await requireStaff();
  if (!paymentsEnabled()) return;
  await sb.rpc('approve_payment', { p_payment: str(fd, 'id') });
  revalidatePath('/staff', 'layout');
}
export async function rejectPayment(fd) {
  const { sb } = await requireStaff();
  if (!paymentsEnabled()) return;
  await sb.rpc('reject_payment', { p_payment: str(fd, 'id'), p_note: str(fd, 'note', 300) });
  revalidatePath('/staff', 'layout');
}

// ---------- questions ----------
export async function answerQuestion(_p, fd) {
  const { sb, user } = await requireStaff();
  const question_id = str(fd, 'question_id');
  const body = str(fd, 'body', 4000) || null;
  const media_path = path(fd, 'media_path');
  const media_kind = media_path ? (fd.get('media_kind') === 'video' ? 'video' : 'voice') : null;
  if (!body && !media_path) return { error: 'اكتب الرد أو ارفع فويس / فيديو.' };
  const { error } = await sb.from('answers').insert({ question_id, staff_id: user.id, body, media_path, media_kind });
  if (error) return { error: 'ما اتبعتش: ' + error.message };
  await sb.from('questions').update({ status: 'answered' }).eq('id', question_id);
  revalidatePath('/staff/questions');
  return { ok: 'اتبعت الرد.' };
}

// ---------- universities ----------
export async function addUniversity(fd) {
  const { sb } = await requireStaff();
  const name = str(fd, 'name', 120);
  if (name) await sb.from('universities').insert({ name, short: str(fd, 'short', 30) || null });
  revalidatePath('/staff/universities');
}
export async function deleteUniversity(fd) {
  const { sb } = await requireStaff();
  await sb.from('universities').delete().eq('id', str(fd, 'id'));
  revalidatePath('/staff/universities');
}

// ---------- teachers (admin only) ----------
export async function createTeacher(_p, fd) {
  await requireAdmin();
  const email = str(fd, 'email', 200).toLowerCase(), full_name = str(fd, 'full_name', 120);
  const phone = str(fd, 'phone', 20).replace(/[^\d]/g, ''), password = String(fd.get('password') || '');
  if (!email.includes('@') || full_name.length < 3 || password.length < 10) return { error: 'محتاج اسم وإيميل وكلمة سر 10 على الأقل.' };
  const ad = supabaseAdmin();
  const { data, error } = await ad.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name, phone } });
  if (error) return { error: 'ما اتعملش: ' + error.message };
  await ad.from('profiles').update({ role: 'teacher' }).eq('id', data.user.id);
  revalidatePath('/staff/teachers');
  return { ok: `اتعمل حساب المدرس ${full_name}. ابعتله الإيميل وكلمة السر بنفسك، وخليه يغيّرها.` };
}
export async function setTeacherActive(fd) {
  await requireAdmin();
  await supabaseAdmin().from('profiles').update({ blocked: fd.get('blocked') === 'true' }).eq('id', str(fd, 'id')).eq('role', 'teacher');
  revalidatePath('/staff/teachers');
}

