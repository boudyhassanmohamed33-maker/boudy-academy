'use server';
import { revalidatePath } from 'next/cache';
import { getMe, requireTeacher, requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { canManage } from '@/lib/staff';
import { isTeacher, isAdmin } from '@/lib/roles';
import { LABS } from '@/lib/fun';
import { parseLessonBank } from '@/lib/fun/importLesson';

const UUID = /^[0-9a-f-]{36}$/i;
const KINDS = ['quiz', 'truefalse', 'match', 'order', 'spell', 'lab'];
const str = (fd, k, n = 300) => String(fd.get(k) ?? '').trim().slice(0, n);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

// read the activity's own fields from the form (the answer stays on the server; students never get it)
function readData(kind, fd, t) {
  if (kind === 'quiz') {
    const q = str(fd, 'q', 400);
    const all = [0, 1, 2, 3, 4, 5].map((i) => str(fd, `opt${i}`, 160));
    const picked = int(fd.get('answer'), 0, 5, 0);
    const options = all.filter(Boolean);
    if (!q || options.length < 2) return { error: t('Write the question and at least two choices.', 'اكتب السؤال واختيارين على الأقل.') };
    if (!all[picked]) return { error: t('The choice marked as right is empty.', 'الاختيار المحدد كإجابة صحيحة فارغ.') };
    const answer = all.slice(0, picked).filter(Boolean).length;
    // round 32: a stop inside the video may hold more questions, one for each further try (q_1, opt_1_0, answer_1 …)
    const more = [];
    for (let k = 1; k <= 9; k++) {
      const mq = str(fd, `q_${k}`, 400);
      const mall = [0, 1, 2, 3, 4, 5].map((i) => str(fd, `opt_${k}_${i}`, 160));
      if (!mq && !mall.some(Boolean)) continue;
      const mopts = mall.filter(Boolean);
      const mp = int(fd.get(`answer_${k}`), 0, 5, 0);
      if (!mq || mopts.length < 2) return { error: t(`Question ${k + 1}: write the question and at least two choices, or leave it all empty.`, `السؤال ${k + 1}: اكتب السؤال واختيارين على الأقل، أو اتركه فارغًا بالكامل.`) };
      if (!mall[mp]) return { error: t(`Question ${k + 1}: the choice marked as right is empty.`, `السؤال ${k + 1}: الاختيار المحدد كإجابة صحيحة فارغ.`) };
      more.push({ q: mq, options: mopts, answer: mall.slice(0, mp).filter(Boolean).length });
    }
    return { data: more.length ? { q, options, answer, more } : { q, options, answer } };
  }
  if (kind === 'truefalse') {
    const q = str(fd, 'q', 400);
    if (!q) return { error: t('Write the sentence to judge.', 'اكتب العبارة المطلوب الحكم عليها.') };
    return { data: { q, answer: fd.get('answer') === 'true' } };
  }
  if (kind === 'match') {
    const pairs = String(fd.get('pairs') || '').split('\n').map((l) => l.split(/\s*=\s*/)).filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join('=').trim())
      .map((p) => [p[0].trim().slice(0, 80), p.slice(1).join('=').trim().slice(0, 80)]).slice(0, 8);
    if (pairs.length < 2) return { error: t('Write at least two pairs, one per line: word = meaning', 'اكتب زوجين على الأقل، كل زوج في سطر: الكلمة = المعنى') };
    if (new Set(pairs.map((p) => p[1].toLowerCase())).size !== pairs.length) return { error: t('Each right side must be different.', 'يجب أن يختلف كل طرف أيمن عن الآخر.') };
    return { data: { pairs } };
  }
  if (kind === 'order') {
    const sentence = str(fd, 'sentence', 200).replace(/\s+/g, ' ');
    if (sentence.split(' ').length < 3) return { error: t('Write a sentence of at least three words.', 'اكتب جملة من ثلاث كلمات على الأقل.') };
    return { data: { sentence, hint: str(fd, 'hint', 200) || null } };
  }
  if (kind === 'spell') {
    const word = str(fd, 'word', 40);
    if (!word || /\s/.test(word)) return { error: t('Write one word to spell.', 'اكتب كلمة واحدة للتهجئة.') };
    return { data: { word, hint: str(fd, 'hint', 200) || null } };
  }
  const lab = LABS.includes(String(fd.get('lab'))) ? String(fd.get('lab')) : 'control';
  return { data: { lab, note: str(fd, 'note', 400) || null } };
}

async function lessonOf(sb, lessonId) {
  if (!UUID.test(lessonId)) return null;
  const { data } = await sb.from('lessons').select('id, subject_id, title').eq('id', lessonId).maybeSingle();
  if (!data || !(await canManage(sb, data.subject_id))) return null;
  return data;
}

// The teacher adds or edits one activity: before the video, at a time inside it, or after it.
export async function saveActivity(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return { error: t('Not allowed.', 'غير مسموح.') };
  const kind = KINDS.includes(String(fd.get('kind'))) ? String(fd.get('kind')) : null;
  if (!kind) return { error: t('Choose the kind of activity.', 'اختر نوع النشاط.') };
  const r = readData(kind, fd, t);
  if (r.error) return { error: r.error };
  const place = ['before', 'during', 'after'].includes(String(fd.get('place'))) ? String(fd.get('place')) : 'after';
  const at_sec = place === 'during' ? int(fd.get('at_min'), 0, 600, 0) * 60 + int(fd.get('at_s'), 0, 59, 0) : null;
  // round 32: a stop at 0:00 would stop the video before it starts
  if (place === 'during' && at_sec < 1) return { error: t('Write the minute and second where the video stops (after 0:00).', 'اكتب الدقيقة والثانية التي يتوقف عندها الفيديو (بعد 0:00).') };
  if (place !== 'during' && r.data.more) delete r.data.more;
  const row = { lesson_id: lesson.id, kind, place, at_sec, title: str(fd, 'title', 160) || null, data: r.data,
    points: int(fd.get('points'), 0, 1000, 10), live: fd.get('live') === 'on' };
  const id = String(fd.get('id') || '');
  const { error } = UUID.test(id)
    ? await sb.from('fun_activities').update(row).eq('id', id).eq('lesson_id', lesson.id)
    : await sb.from('fun_activities').insert({ ...row, position: int(fd.get('position'), 0, 9999, 0) });
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
  return { ok: row.live ? t('Saved and shown to students.', 'تم الحفظ وأصبح ظاهرًا للطلاب.') : t('Saved as a draft (hidden from students).', 'تم الحفظ كمسودة (مخفي عن الطلاب).'), reset: !UUID.test(id) };
}

export async function deleteActivity(fd) {
  const { sb } = await requireTeacher();
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return;
  await sb.from('fun_activities').delete().eq('id', String(fd.get('id') || '')).eq('lesson_id', lesson.id);
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
}

// show / hide one activity (an AI draft stays hidden until the teacher shows it)
export async function setActivityLive(fd) {
  const { sb } = await requireTeacher();
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return;
  await sb.from('fun_activities').update({ live: fd.get('live') === '1' }).eq('id', String(fd.get('id') || '')).eq('lesson_id', lesson.id);
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
}

// the teacher's switch for the whole lesson
export async function setLessonFun(fd) {
  const { sb } = await requireTeacher();
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return;
  await sb.from('lessons').update({ fun_on: fd.get('on') === '1' }).eq('id', lesson.id);
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
}

// Questions drafted by Gemini (only when the admin added GEMINI_API_KEY in Vercel; otherwise nothing is called).
// They are saved hidden; the teacher reads, fixes and shows them.
export async function aiDraft(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { error: t('Questions by AI are off. The admin can switch them on by adding a Gemini key.', 'الأسئلة بالذكاء الاصطناعي متوقفة. يمكن للمدير تشغيلها بإضافة مفتاح Gemini.') };
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return { error: t('Not allowed.', 'غير مسموح.') };
  const topic = str(fd, 'topic', 1500);
  const n = int(fd.get('n'), 1, 5, 3);
  const langPick = fd.get('qlang') === 'ar' ? 'Arabic' : 'English';
  if (topic.length < 10) return { error: t('Write a few lines about what the lesson explains.', 'اكتب بضعة أسطر عما يشرحه الدرس.') };
  const prompt = `You write short practice questions for students. Lesson title: "${lesson.title}". What the lesson covers: """${topic}""".
Write ${n} questions in ${langPick}. Mix multiple choice (4 choices) and true/false. Keep each question under 200 characters.
Answer only with JSON: [{"kind":"quiz","q":"...","options":["...","...","...","..."],"answer":0},{"kind":"truefalse","q":"...","answer":true}]`;
  const model = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').replace(/[^a-zA-Z0-9.\-_]/g, '');
  let items = [];
  try {
    const ctl = AbortSignal.timeout(25000);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: ctl,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.6, maxOutputTokens: 2048 } }),
    });
    if (!res.ok) return { error: res.status === 429 ? t('The free AI limit was reached. Try again later.', 'تم الوصول إلى الحد المجاني للذكاء الاصطناعي. حاول لاحقًا.') : t('The AI did not answer. Check the key in Vercel.', 'لم يستجب الذكاء الاصطناعي. راجع المفتاح في Vercel.') };
    const j = await res.json();
    const text = j?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '[]';
    items = JSON.parse(text.replace(/^```(json)?|```$/g, '').trim());
  } catch {
    return { error: t('The AI did not answer in time. Try again.', 'لم يستجب الذكاء الاصطناعي في الوقت المناسب. حاول مرة أخرى.') };
  }
  const rows = (Array.isArray(items) ? items : []).slice(0, n).map((x) => {
    if (x?.kind === 'truefalse' && x.q) return { kind: 'truefalse', data: { q: String(x.q).slice(0, 400), answer: !!x.answer } };
    const options = Array.isArray(x?.options) ? x.options.map((o) => String(o).slice(0, 160)).filter(Boolean).slice(0, 6) : [];
    const answer = Number(x?.answer);
    if (x?.q && options.length >= 2 && Number.isInteger(answer) && answer >= 0 && answer < options.length) return { kind: 'quiz', data: { q: String(x.q).slice(0, 400), options, answer } };
    return null;
  }).filter(Boolean).map((x, i) => ({ ...x, lesson_id: lesson.id, place: 'after', points: 10, live: false, source: 'ai', position: 500 + i }));
  if (!rows.length) return { error: t('The AI answer could not be read. Try again.', 'تعذرت قراءة رد الذكاء الاصطناعي. حاول مرة أخرى.') };
  const { error } = await sb.from('fun_activities').insert(rows);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
  return { ok: t(`${rows.length} draft question(s) added below, hidden from students. Check them, then press Show.`, `تمت إضافة ${rows.length} سؤال كمسودة بالأسفل، مخفية عن الطلاب. راجعها ثم اضغط «إظهار».`) };
}

// ---------- prizes (each teacher defines his own; nothing shows to students until he adds one) ----------
export async function savePrize(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) return { error: t('Not allowed.', 'غير مسموح.') };
  const title = str(fd, 'title', 120);
  const cost = int(fd.get('cost'), 0, 1000000, 0);
  const stockRaw = String(fd.get('stock') ?? '').trim();
  if (title.length < 2) return { error: t('Write the prize name.', 'اكتب اسم الجائزة.') };
  if (cost < 1) return { error: t('Write the price in streaks.', 'اكتب السعر بالاستريكات.') };
  const row = { title, details: str(fd, 'details', 500) || null, cost, stock: stockRaw === '' ? null : int(stockRaw, 0, 100000, 0), active: fd.get('active') !== 'off' };
  const id = String(fd.get('id') || '');
  const { error } = UUID.test(id) ? await sb.from('fun_prizes').update(row).eq('id', id) : await sb.from('fun_prizes').insert(row);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath('/staff/fun');
  return { ok: t('Saved.', 'تم الحفظ.'), reset: !UUID.test(id) };
}

export async function deletePrize(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) return;
  // a prize already asked for is hidden instead, so the requests keep their history
  await sb.from('fun_prizes').update({ active: false }).eq('id', String(fd.get('id') || ''));
  revalidatePath('/staff/fun');
}

export async function decideRedeem(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) return { error: t('Not allowed.', 'غير مسموح.') };
  const ok = fd.get('ok') === '1';
  const { error } = await sb.rpc('fun_decide', { p_id: String(fd.get('id') || ''), p_ok: ok, p_note: str(fd, 'note', 300) });
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath('/staff/fun');
  return { ok: ok ? t('Marked as given.', 'تم تسجيل التسليم.') : t('Declined; the streaks went back to the student.', 'تم الرفض، وعادت الاستريكات إلى الطالب.') };
}


export async function setTrackFun(fd) {
  const { sb } = await requireAdmin();
  await sb.from('universities').update({ fun_off: fd.get('off') === '1' }).eq('id', String(fd.get('id') || ''));
  revalidatePath('/staff/fun');
}

// ---------- the student ----------
export async function answerFun(activityId, answer) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked) return { error: 'auth' };
  if (!UUID.test(String(activityId || ''))) return { error: 'bad' };
  const { data, error } = await sb.rpc('fun_answer', { p_activity: activityId, p_answer: answer && typeof answer === 'object' ? answer : {} });
  if (error) return { error: 'failed' };
  const r = Array.isArray(data) ? data[0] : data;
  return { ok: true, correct: !!r?.correct, points: Number(r?.points) || 0, solution: r?.solution || {}, first: !!r?.first };
}

export async function redeemPrize(_p, fd) {
  const { sb, user, profile } = await getMe();
  const { t } = await getT();
  if (!user || profile?.role !== 'student') return { error: t('Please sign in again.', 'برجاء تسجيل الدخول مرة أخرى.') };
  const { error } = await sb.rpc('fun_redeem', { p_prize: String(fd.get('id') || '') });
  if (error) {
    const m = String(error.message || '');
    return { error: m.includes('enough') ? t('You do not have enough streaks for this prize yet.', 'استريكاتك لا تكفي لهذه الجائزة بعد.') : m.includes('sold') ? t('This prize has run out.', 'نفدت هذه الجائزة.') : t('Could not send the request.', 'تعذر إرسال الطلب.') };
  }
  revalidatePath('/fun');
  return { ok: t('Request sent! Your teacher will hand you the prize.', 'تم إرسال الطلب! سيسلمك المدرس الجائزة.') };
}

// Round 32: many questions at once for a lesson (paste or a .txt / .csv file). Questions with the same stop time
// become one stop inside the video (up to 10: the first try, then a different question for each further try);
// questions with no time go after the video. Format: lib/fun/importLesson.js (shown on the page with an example).
export async function importLessonQuestions(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const lesson = await lessonOf(sb, String(fd.get('lesson_id') || ''));
  if (!lesson) return { error: t('Not allowed.', 'غير مسموح.') };
  let text = String(fd.get('text') || '');
  let name = '';
  const file = fd.get('file');
  if (file && typeof file === 'object' && file.size > 0) {
    if (file.size > 2 * 1024 * 1024) return { error: t('The file is larger than 2 MB.', 'الملف أكبر من 2 ميجابايت.') };
    name = String(file.name || '');
    if (!/\.(csv|txt)$/i.test(name)) return { error: t('Upload a .csv or .txt file.', 'ارفع ملف ‎.csv أو ‎.txt.') };
    text = await file.text();
  }
  if (!text.trim()) return { error: t('Paste the questions or choose a file.', 'الصق الأسئلة أو اختر ملفًا.') };
  const { stops, after, errors } = parseLessonBank(text, name);
  const points = int(fd.get('points'), 0, 1000, 10);
  const live = fd.get('live') !== 'off';
  const fix = (x) => ({ q: String(x.q).slice(0, 400), options: x.options.slice(0, 6).map((o) => String(o).slice(0, 160)), answer: x.answer });
  const rows = [];
  for (const s of stops) {
    for (let i = 0; i < s.items.length; i += 10) {
      const [first, ...more] = s.items.slice(i, i + 10).map(fix);
      rows.push({ lesson_id: lesson.id, kind: 'quiz', place: 'during', at_sec: s.at_sec, data: more.length ? { ...first, more } : first, points, live, position: i });
    }
  }
  after.forEach((x, i) => rows.push({ lesson_id: lesson.id, kind: 'quiz', place: 'after', at_sec: null, data: fix(x), points, live, position: 100 + i }));
  if (rows.length > 300) return { error: t('Up to 300 stops and questions at a time.', 'حتى 300 نقطة وسؤال في المرة الواحدة.') };
  if (!rows.length) return { error: t('No question could be read. ', 'لم يُقرأ أي سؤال. ') + errors.slice(0, 5).join(' · ') };
  const { error } = await sb.from('fun_activities').insert(rows);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath(`/staff/lesson/${lesson.id}/fun`);
  const n = stops.reduce((a, s) => a + s.items.length, 0) + after.length;
  const skipped = errors.length ? t(` Skipped ${errors.length}: `, ` تم تخطي ${errors.length}: `) + errors.slice(0, 5).join(' · ') + (errors.length > 5 ? ' …' : '') : '';
  return { ok: t(`Added ${n} questions: ${stops.length} stop(s) inside the video and ${after.length} after it.`, `تمت إضافة ${n} سؤال: ${stops.length} نقطة توقف داخل الفيديو و${after.length} بعد الفيديو.`) + skipped, reset: true };
}
