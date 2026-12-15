'use server';
import { getT } from '@/lib/lang';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { mailParentResult } from '@/lib/parentMail';
import { requireTeacher, requireStudent, requireGrader } from '@/lib/auth';
import { cairoToISO } from '@/lib/cairoTime';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const s = (fd, k, max = 4000) => String(fd.get(k) || '').trim().slice(0, max);
const id = (fd, k) => { const v = String(fd.get(k) || ''); return UUID.test(v) ? v : null; };
const pts = (v, def = 1) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(100, Math.round(n * 100) / 100) : def; };

// ---------- team: build exams ----------
export async function createExam(_p, fd) {
  const { sb } = await requireTeacher();
  const subject_id = id(fd, 'subject_id');
  const title = s(fd, 'title', 120);
  if (!subject_id) return { error: 'Choose a course.' };
  if (!title) return { error: 'Give the exam a title.' };
  const { data: own } = await sb.rpc('owns_subject', { sid: subject_id });
  if (own !== true) return { error: 'This course is not assigned to you.' };
  // optional: the lecture this exam belongs to (school students take it before the next lecture)
  let lesson_id = id(fd, 'lesson_id');
  if (lesson_id) {
    const { data: l } = await sb.from('lessons').select('subject_id').eq('id', lesson_id).maybeSingle();
    if (l?.subject_id !== subject_id) lesson_id = null;
  }
  const { data, error } = await sb.from('exams').insert({ subject_id, title, lesson_id }).select('id').single();
  if (error) return { error: 'Could not create the exam: ' + error.message };
  redirect(`/staff/exams/${data.id}?ok=new`);
}

export async function saveExam(_p, fd) {
  const { sb } = await requireTeacher();
  const exam = id(fd, 'id');
  if (!exam) return { error: 'Unknown exam.' };
  const title = s(fd, 'title', 120);
  if (!title) return { error: 'Give the exam a title.' };
  const opens_at = cairoToISO(fd.get('opens_at'));
  const closes_at = cairoToISO(fd.get('closes_at'));
  if (opens_at && closes_at && new Date(closes_at) <= new Date(opens_at)) return { error: 'The closing time must be after the opening time.' };
  const dur = s(fd, 'duration_min', 4);
  const duration_min = dur ? Math.round(Number(dur)) : null;
  if (dur && !(duration_min >= 1 && duration_min <= 600)) return { error: 'Time allowed must be between 1 and 600 minutes, or empty for no limit.' };
  const published = fd.get('published') === 'on';
  if (published) {
    const { count } = await sb.from('exam_questions').select('id', { count: 'exact', head: true }).eq('exam_id', exam);
    if (!count) return { error: 'Add at least one question before opening the exam to students.' };
  }
  let lesson_id = id(fd, 'lesson_id');
  if (lesson_id) {
    const [{ data: l }, { data: ex }] = await Promise.all([
      sb.from('lessons').select('subject_id').eq('id', lesson_id).maybeSingle(),
      sb.from('exams').select('subject_id').eq('id', exam).maybeSingle(),
    ]);
    if (!l || l.subject_id !== ex?.subject_id) lesson_id = null;
  }
  const { error } = await sb.from('exams').update({
    lesson_id, title, instructions: s(fd, 'instructions', 2000) || null, opens_at, closes_at, duration_min, published,
    anti_cheat: fd.get('anti_cheat') === 'on', show_answers: fd.get('show_answers') === 'on',
  }).eq('id', exam);
  if (error) return { error: 'Could not save: ' + error.message };
  // round 28: streaks for passing and the pass mark (kept apart so the save above works before the SQL file runs)
  let r28 = '';
  if (fd.has('streaks')) {
    const streaks = Math.max(0, Math.min(1000, parseInt(String(fd.get('streaks') || '0'), 10) || 0));
    const pass_pct = Math.max(1, Math.min(100, parseInt(String(fd.get('pass_pct') || '50'), 10) || 50));
    const { error: e2 } = await sb.from('exams').update({ streaks, pass_pct }).eq('id', exam);
    if (e2) r28 = ' (Streaks and pass mark were not saved: run the round 28 SQL file first.)';
  }
  revalidatePath(`/staff/exams/${exam}`);
  revalidatePath('/staff/exams');
  if (r28) return { error: 'Settings saved.' + r28 };
  return { ok: published ? 'Saved. Students with access to this course can see the exam.' : 'Saved as a draft. Students cannot see it yet.' };
}

export async function deleteExam(fd) {
  const { sb } = await requireTeacher();
  const exam = id(fd, 'id');
  if (exam) await sb.from('exams').delete().eq('id', exam);
  revalidatePath('/staff/exams');
  redirect('/staff/exams');
}

// a stored picture path for this exam: "<exam id>/<uuid>.jpg|png|webp"
const imgPath = (fd, k, exam) => {
  const v = String(fd.get(k) || '');
  return new RegExp(`^${exam}/[0-9a-f-]{36}\\.(jpg|png|webp)$`).test(v) ? v : null;
};

export async function addQuestion(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireTeacher();
  const exam = id(fd, 'exam_id');
  if (!exam) return { error: t('Unknown exam.', 'الاختبار غير موجود.') };
  const kind = fd.get('kind') === 'essay' ? 'essay' : 'mcq';
  const body = s(fd, 'body', 4000);
  if (!body) return { error: t('Write the question.', 'اكتب السؤال.') };
  const points = pts(fd.get('points'), kind === 'essay' ? 5 : 1);
  let choices = null, correct = null;
  if (kind === 'mcq') {
    choices = [0, 1, 2, 3, 4, 5].map((i) => s(fd, `choice${i}`, 500));
    const right = Number(fd.get('correct'));
    const kept = [];
    choices.forEach((c, i) => { if (c) { if (i === right) correct = kept.length; kept.push(c); } });
    choices = kept;
    if (choices.length < 2) return { error: t('Write at least two choices.', 'اكتب اختيارين على الأقل.') };
    if (correct === null) return { error: t('Mark the right answer (it must be one of the filled choices).', 'حدد الإجابة الصحيحة (يجب أن تكون من الاختيارات المكتوبة).') };
  }
  const image_path = imgPath(fd, 'image_path', exam);
  const { data: last } = await sb.from('exam_questions').select('position').eq('exam_id', exam).order('position', { ascending: false }).limit(1).maybeSingle();
  const { data: q, error } = await sb.from('exam_questions').insert({ exam_id: exam, kind, body, choices, points, image_path, position: (last?.position || 0) + 1 }).select('id').single();
  if (error || !q) return { error: t('Could not add the question: ', 'تعذر إضافة السؤال: ') + (error?.message || '') };
  if (kind === 'mcq') {
    const k = await sb.from('exam_keys').insert({ question_id: q.id, correct });
    if (k.error) { await sb.from('exam_questions').delete().eq('id', q.id); return { error: t('Could not save the right answer: ', 'تعذر حفظ الإجابة الصحيحة: ') + k.error.message }; }
  }
  const exp = s(fd, 'explanation', 4000), expImg = imgPath(fd, 'explanation_image', exam);
  let note = '';
  if (exp || expImg) {
    const x = await sb.from('exam_explanations').insert({ question_id: q.id, body: exp || null, image_path: expImg });
    if (x.error) note = t(' The model answer was not saved; add it again from the question.', ' لم تُحفظ الإجابة النموذجية، أضفها مرة أخرى من السؤال.');
  }
  revalidatePath(`/staff/exams/${exam}`);
  return { ok: t('Question added.', 'تمت إضافة السؤال.') + note, n: Date.now() };
}

export async function saveExplanation(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireTeacher();
  const exam = id(fd, 'exam_id'), q = id(fd, 'question_id');
  if (!exam || !q) return { error: t('Unknown question.', 'السؤال غير موجود.') };
  const body = s(fd, 'explanation', 4000), image_path = imgPath(fd, 'explanation_image', exam);
  const { data: qq } = await sb.from('exam_questions').select('id').eq('id', q).eq('exam_id', exam).maybeSingle();
  if (!qq) return { error: t('Unknown question.', 'السؤال غير موجود.') };
  const r = !body && !image_path
    ? await sb.from('exam_explanations').delete().eq('question_id', q)
    : await sb.from('exam_explanations').upsert({ question_id: q, body: body || null, image_path }, { onConflict: 'question_id' });
  if (r.error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + r.error.message };
  revalidatePath(`/staff/exams/${exam}`);
  return { ok: body || image_path ? t('Model answer saved.', 'تم حفظ الإجابة النموذجية.') : t('Model answer removed.', 'تمت إزالة الإجابة النموذجية.') };
}

export async function deleteQuestion(fd) {
  const { sb } = await requireTeacher();
  const q = id(fd, 'id'), exam = id(fd, 'exam_id');
  if (q) await sb.from('exam_questions').delete().eq('id', q);
  if (exam) revalidatePath(`/staff/exams/${exam}`);
}

export async function moveQuestion(fd) {
  const { sb } = await requireTeacher();
  const exam = id(fd, 'exam_id'), q = id(fd, 'id');
  const dir = fd.get('dir') === 'up' ? -1 : 1;
  if (!exam || !q) return;
  const { data: list } = await sb.from('exam_questions').select('id, position').eq('exam_id', exam).order('position').order('id');
  const arr = list || [];
  const i = arr.findIndex((x) => x.id === q), j = i + dir;
  if (i < 0 || j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  await Promise.all(arr.map((x, n) => sb.from('exam_questions').update({ position: n + 1 }).eq('id', x.id)));
  revalidatePath(`/staff/exams/${exam}`);
}

// ---------- team: marking ----------
export async function gradeAttempt(_p, fd) {
  const { sb } = await requireGrader();
  const attempt = id(fd, 'attempt_id');
  if (!attempt) return { error: 'Unknown attempt.' };
  const grades = {};
  for (const [k, v] of fd.entries()) {
    const m = /^points_(.+)$/.exec(k);
    if (m && UUID.test(m[1])) grades[m[1]] = { points: Number(v) || 0, feedback: s(fd, `fb_${m[1]}`, 2000) };
  }
  const { error } = await sb.rpc('grade_attempt', { p_attempt: attempt, p_grades: grades, p_feedback: s(fd, 'feedback', 2000) });
  if (error) return { error: 'Could not save the grade: ' + error.message };
  after(() => mailParentResult(attempt));
  revalidatePath(`/staff/exams/attempt/${attempt}`);
  return { ok: 'Grade saved. The student can see it now.' };
}

export async function resetAttempt(fd) {
  const { sb } = await requireTeacher();
  const attempt = id(fd, 'id'), exam = id(fd, 'exam_id');
  if (attempt) await sb.from('exam_attempts').delete().eq('id', attempt);
  if (exam) { revalidatePath(`/staff/exams/${exam}/results`); redirect(`/staff/exams/${exam}/results`); }
}

// ---------- students ----------
export async function startExam(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireStudent();
  const exam = id(fd, 'exam_id');
  if (!exam) return { error: t('Unknown exam.', 'الاختبار غير موجود.') };
  const { error } = await sb.rpc('start_exam', { p_exam: exam });
  if (error) {
    const m = error.message || '';
    return { error: m.includes('not open') ? t('This exam has not opened yet.', 'لم يبدأ هذا الاختبار بعد.') : m.includes('closed') ? t('This exam has closed.', 'انتهى موعد هذا الاختبار.') : t('You cannot start this exam.', 'لا يمكنك بدء هذا الاختبار.') };
  }
  redirect(`/exams/${exam}`);
}

export async function submitExam(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireStudent();
  const attempt = id(fd, 'attempt_id'), exam = id(fd, 'exam_id');
  if (!attempt || !exam) return { error: t('Unknown exam.', 'الاختبار غير موجود.') };
  const answers = {};
  for (const [k, v] of fd.entries()) {
    const m = /^(c|t|f)_(.+)$/.exec(k);
    if (!m || !UUID.test(m[2])) continue;
    if (m[1] === 'c') answers[m[2]] = { choice: Number(v) };
    else if (m[1] === 't') answers[m[2]] = { ...(answers[m[2]] || {}), text: String(v).slice(0, 10000) };
    else {
      const a = answers[m[2]] || {};
      const files = Array.isArray(a.files) ? a.files : [];
      if (files.length < 10 && /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|pdf)$/.test(String(v))) files.push(String(v));
      answers[m[2]] = { ...a, files };
    }
  }
  const { error } = await sb.rpc('submit_exam', { p_attempt: attempt, p_answers: answers });
  if (error && !String(error.message).includes('already submitted')) return { error: t('Could not hand in your answers. Please try again.', 'تعذر تسليم إجاباتك، برجاء المحاولة مرة أخرى.') };
  // a fully auto-marked exam: the parent's card goes out now (one with written answers goes out after marking)
  after(() => mailParentResult(attempt));
  revalidatePath('/exams');
  redirect(`/exams/${exam}?done=1`);
}
