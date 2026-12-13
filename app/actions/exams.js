'use server';
import { getT } from '@/lib/lang';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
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
  const { data, error } = await sb.from('exams').insert({ subject_id, title }).select('id').single();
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
  const { error } = await sb.from('exams').update({
    title, instructions: s(fd, 'instructions', 2000) || null, opens_at, closes_at, duration_min, published,
    anti_cheat: fd.get('anti_cheat') === 'on', show_answers: fd.get('show_answers') === 'on',
  }).eq('id', exam);
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath(`/staff/exams/${exam}`);
  revalidatePath('/staff/exams');
  return { ok: published ? 'Saved. Students with access to this course can see the exam.' : 'Saved as a draft. Students cannot see it yet.' };
}

export async function deleteExam(fd) {
  const { sb } = await requireTeacher();
  const exam = id(fd, 'id');
  if (exam) await sb.from('exams').delete().eq('id', exam);
  revalidatePath('/staff/exams');
  redirect('/staff/exams');
}

export async function addQuestion(_p, fd) {
  const { sb } = await requireTeacher();
  const exam = id(fd, 'exam_id');
  if (!exam) return { error: 'Unknown exam.' };
  const kind = fd.get('kind') === 'essay' ? 'essay' : 'mcq';
  const body = s(fd, 'body', 4000);
  if (!body) return { error: 'Write the question.' };
  const points = pts(fd.get('points'), kind === 'essay' ? 5 : 1);
  let choices = null, correct = null;
  if (kind === 'mcq') {
    choices = [0, 1, 2, 3, 4, 5].map((i) => s(fd, `choice${i}`, 500));
    const right = Number(fd.get('correct'));
    const kept = [];
    choices.forEach((c, i) => { if (c) { if (i === right) correct = kept.length; kept.push(c); } });
    choices = kept;
    if (choices.length < 2) return { error: 'Write at least two choices.' };
    if (correct === null) return { error: 'Mark the right answer (it must be one of the filled choices).' };
  }
  const { data: last } = await sb.from('exam_questions').select('position').eq('exam_id', exam).order('position', { ascending: false }).limit(1).maybeSingle();
  const { data: q, error } = await sb.from('exam_questions').insert({ exam_id: exam, kind, body, choices, points, position: (last?.position || 0) + 1 }).select('id').single();
  if (error) return { error: 'Could not add the question: ' + error.message };
  if (kind === 'mcq') {
    const k = await sb.from('exam_keys').insert({ question_id: q.id, correct });
    if (k.error) { await sb.from('exam_questions').delete().eq('id', q.id); return { error: 'Could not save the right answer: ' + k.error.message }; }
  }
  revalidatePath(`/staff/exams/${exam}`);
  return { ok: 'Question added.', n: Date.now() };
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
    const m = /^(c|t)_(.+)$/.exec(k);
    if (!m || !UUID.test(m[2])) continue;
    if (m[1] === 'c') answers[m[2]] = { choice: Number(v) };
    else answers[m[2]] = { text: String(v).slice(0, 10000) };
  }
  const { error } = await sb.rpc('submit_exam', { p_attempt: attempt, p_answers: answers });
  if (error && !String(error.message).includes('already submitted')) return { error: t('Could not hand in your answers. Please try again.', 'تعذر تسليم إجاباتك، برجاء المحاولة مرة أخرى.') };
  revalidatePath('/exams');
  redirect(`/exams/${exam}?done=1`);
}
