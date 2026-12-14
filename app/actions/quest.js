'use server';
import { revalidatePath } from 'next/cache';
import { getMe, requireTeacher, requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { canManage } from '@/lib/staff';
import { isAdmin } from '@/lib/roles';
import { ACADEMY, isWorld } from '@/lib/quest/world';
import { THEMES } from '@/lib/quest/engine';
import { parseBank } from '@/lib/quest/importText';

const UUID = /^[0-9a-f-]{36}$/i;
const str = (fd, k, n = 300) => String(fd.get(k) ?? '').trim().slice(0, n);
const int = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

// ---------------------------------------------------------------- the student's game (every check is in the database)
async function student() {
  const me = await getMe();
  if (!me.user || me.profile?.role !== 'student' || me.profile.blocked) return null;
  return me;
}
async function call(fn, args) {
  const me = await student();
  const { t } = await getT();
  if (!me) return { error: t('Sign in as a student to play.', 'سجّل الدخول كطالب لتلعب.') };
  if (!isWorld(args.p_world)) return { error: t('Not allowed.', 'غير مسموح.') };
  const { data, error } = await me.sb.rpc(fn, args);
  if (error) {
    const m = String(error.message || '');
    if (/not allowed/.test(m)) return { error: t('This game is not open for you.', 'هذه اللعبة غير متاحة لك.') };
    if (/too fast|no door|not playing|no question/.test(m)) return { error: t('The game was restarted. Start again from level 1.', 'أُعيد تشغيل اللعبة. ابدأ من جديد من المستوى 1.'), restart: true };
    return { error: t('Connection problem. Try again.', 'مشكلة في الاتصال. حاول مرة أخرى.') };
  }
  return { data: data || {} };
}

export async function questBegin(world) { return call('quest_begin', { p_world: world }); }
export async function questDoor(world) { return call('quest_door', { p_world: world }); }
export async function questAnswer(world, question, pick) {
  if (!UUID.test(String(question))) return { error: 'bad' };
  const r = await call('quest_answer', { p_world: world, p_question: question, p_pick: Number.isInteger(pick) ? pick : null });
  if (r.data && !r.data.ok) revalidatePath('/quest');
  return r;
}
export async function questClear(world, level) {
  const r = await call('quest_clear', { p_world: world, p_level: int(level, 1, 100000, 1) });
  if (r.data?.points) revalidatePath('/fun');
  return r;
}
export async function questLose(world) {
  const r = await call('quest_lose', { p_world: world });
  revalidatePath('/quest');
  return r;
}

// ---------------------------------------------------------------- the team: worlds, question bank, hand-made levels
// may this person change the bank / levels of this world? the admin: every world; a teacher: his own courses
async function worldFor(fd, key = 'world') {
  const { sb, profile } = await requireTeacher();
  const w = String(fd.get(key) || '');
  if (!isWorld(w)) return null;
  if (w === ACADEMY) return isAdmin(profile) ? { sb, world: w, subject: null } : null;
  return (await canManage(sb, w)) ? { sb, world: w, subject: w } : null;
}
const back = () => revalidatePath('/staff/quest');

function readQuestion(fd, t) {
  const question = str(fd, 'question', 600);
  const all = [0, 1, 2, 3, 4, 5].map((i) => str(fd, `opt${i}`, 300));
  const picked = int(fd.get('answer'), 0, 5, 0);
  const options = all.filter(Boolean);
  if (question.length < 2 || options.length < 2) return { error: t('Write the question and at least two choices.', 'اكتب السؤال واختيارين على الأقل.') };
  if (!all[picked]) return { error: t('The choice marked as right is empty.', 'الاختيار المحدد كإجابة صحيحة فارغ.') };
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return { error: t('Two choices are the same.', 'يوجد اختياران متطابقان.') };
  return { row: { question, options, answer: all.slice(0, picked).filter(Boolean).length,
    explain: str(fd, 'explain', 600) || null, seconds: int(fd.get('seconds'), 5, 300, 30), active: fd.get('active') !== 'off' } };
}
const trackOf = (fd) => { const u = String(fd.get('track') || ''); return UUID.test(u) ? u : null; };

export async function saveQuestion(_p, fd) {
  const { t } = await getT();
  const w = await worldFor(fd);
  if (!w) return { error: t('Not allowed.', 'غير مسموح.') };
  const r = readQuestion(fd, t);
  if (r.error) return r;
  const row = { ...r.row, subject_id: w.subject, university_id: w.subject ? null : trackOf(fd) };
  const id = String(fd.get('id') || '');
  const { error } = UUID.test(id)
    ? await w.sb.from('quest_questions').update(row).eq('id', id)
    : await w.sb.from('quest_questions').insert(row);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  back();
  return { ok: t('Saved.', 'تم الحفظ.') };
}

export async function deleteQuestion(fd) {
  const w = await worldFor(fd);
  if (!w) return;
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await w.sb.from('quest_questions').delete().eq('id', id);
  back();
}

// many questions at once, pasted or from a file (text or CSV); the format is in lib/quest/importText
export async function importQuestions(_p, fd) {
  const { t } = await getT();
  const w = await worldFor(fd);
  if (!w) return { error: t('Not allowed.', 'غير مسموح.') };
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
  const { items, errors } = parseBank(text, name);
  if (items.length > 1000) return { error: t('Up to 1000 questions at a time.', 'حتى 1000 سؤال في المرة الواحدة.') };
  const seconds = int(fd.get('seconds'), 5, 300, 30);
  const track = w.subject ? null : trackOf(fd);
  const rows = items.map((q) => ({ ...q, seconds: q.seconds || seconds, subject_id: w.subject, university_id: track, active: true }));
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await w.sb.from('quest_questions').insert(rows.slice(i, i + 200));
    if (error) return { error: t(`Saved ${i} questions, then stopped: `, `تم حفظ ${i} سؤال ثم توقف الحفظ: `) + error.message };
  }
  back();
  const skipped = errors.length ? t(` Skipped ${errors.length}: `, ` تم تخطي ${errors.length}: `) + errors.slice(0, 5).join(' · ') + (errors.length > 5 ? ' …' : '') : '';
  if (!rows.length) return { error: t('No question could be read.', 'لم يُقرأ أي سؤال.') + skipped };
  return { ok: t(`Added ${rows.length} questions.`, `تمت إضافة ${rows.length} سؤال.`) + skipped };
}

export async function saveQuestLevel(_p, fd) {
  const { t } = await getT();
  const w = await worldFor(fd);
  if (!w) return { error: t('Not allowed.', 'غير مسموح.') };
  const title = str(fd, 'title', 80);
  if (!title) return { error: t('Write the level name.', 'اكتب اسم المستوى.') };
  const q = String(fd.get('question_id') || '');
  const row = { title, theme: THEMES.includes(String(fd.get('theme'))) ? String(fd.get('theme')) : 'grass',
    difficulty: int(fd.get('difficulty'), 1, 10, 1), question_id: UUID.test(q) ? q : null, subject_id: w.subject };
  const id = String(fd.get('id') || '');
  let error;
  if (UUID.test(id)) ({ error } = await w.sb.from('quest_levels').update(row).eq('id', id));
  else {
    let last = w.sb.from('quest_levels').select('position').order('position', { ascending: false }).limit(1);
    last = w.subject ? last.eq('subject_id', w.subject) : last.is('subject_id', null);
    const { data } = await last;
    ({ error } = await w.sb.from('quest_levels').insert({ ...row, position: (data?.[0]?.position ?? 0) + 1 }));
  }
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  back();
  return { ok: t('Saved.', 'تم الحفظ.') };
}

export async function deleteQuestLevel(fd) {
  const w = await worldFor(fd);
  if (!w) return;
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await w.sb.from('quest_levels').delete().eq('id', id);
  back();
}

// move a hand-made level one place up or down
export async function moveQuestLevel(fd) {
  const w = await worldFor(fd);
  if (!w) return;
  const id = String(fd.get('id') || '');
  let q = w.sb.from('quest_levels').select('id, position, created_at').order('position').order('created_at').order('id');
  q = w.subject ? q.eq('subject_id', w.subject) : q.is('subject_id', null);
  const { data } = await q;
  const list = data || [];
  const i = list.findIndex((l) => l.id === id);
  const j = fd.get('dir') === 'up' ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await Promise.all(list.map((l, k) => (l.position === k + 1 ? null : w.sb.from('quest_levels').update({ position: k + 1 }).eq('id', l.id))).filter(Boolean));
  back();
}

// the admin: points per level and the prize text shown to students
export async function saveQuestSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const until = String(fd.get('prize_until') || '');
  const { error } = await sb.from('fun_settings').update({
    quest_points: int(fd.get('quest_points'), 0, 1000, 10),
    quest_prize: str(fd, 'prize', 300) || null,
    quest_prize_until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null,
  }).eq('id', true);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/quest'); revalidatePath('/quest');
  return { ok: t('Saved.', 'تم الحفظ.') };
}
