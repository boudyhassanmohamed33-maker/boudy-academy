'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe, requireTeacher, requireAdmin, requireAdminOrManager } from '@/lib/auth';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { canManage } from '@/lib/staff';
import { isAdmin } from '@/lib/roles';
import { ACADEMY, isWorld } from '@/lib/quest/world';
import { THEMES } from '@/lib/quest/engine';
import { parseBank, picKey } from '@/lib/quest/importText';
import { signMany } from '@/lib/media';

const UUID = /^[0-9a-f-]{36}$/i;
const PRIZE_PIC = /^academy\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;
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
    if (/trial used/.test(m)) return { error: t('Free games are closed for you now. Join the draw to keep playing with questions.', 'المحاولات المجانية مغلقة لك الآن. اشترك في السحب لتكمل اللعب بالأسئلة.'), used: true };
    if (/too fast|no door|not playing|no question/.test(m)) return { error: t('The game was restarted. Start this level again.', 'أُعيد تشغيل اللعبة. ابدأ هذا المستوى من جديد.'), restart: true };
    return { error: t('Connection problem. Try again.', 'مشكلة في الاتصال. حاول مرة أخرى.') };
  }
  return { data: data || {} };
}

export async function questBegin(world) { return call('quest_begin', { p_world: world }); }
// a picture question: a short signed link, made only for the question now on the student's screen
export async function questDoor(world) {
  const r = await call('quest_door', { p_world: world });
  const img = r.data?.question?.img;
  if (r.data?.question) {
    delete r.data.question.img;
    if (img) r.data.question.imgUrl = (await signMany('quest-media', [img], 900))[img] || null;
  }
  return r;
}
export async function questAnswer(world, question, pick) {
  if (!UUID.test(String(question))) return { error: 'bad' };
  const r = await call('quest_answer', { p_world: world, p_question: question, p_pick: Number.isInteger(pick) ? pick : null });
  if (r.data && !r.data.ok) revalidatePath('/quest');
  if (r.data?.fun) revalidatePath('/fun');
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

// ---------------------------------------------------------------- the admin team tries the game (practice only)
// Real levels, doors and questions; the database writes nothing (no state, score, streaks, ranking or draw).
async function practiceCall(fn, args) {
  const me = await getMe();
  const { t } = await getT();
  if (!me.user || !me.profile || me.profile.blocked || !['admin', 'manager'].includes(me.profile.role)) return { error: t('Not allowed.', 'غير مسموح.') };
  if (args.p_world !== undefined && !isWorld(args.p_world)) return { error: t('Not allowed.', 'غير مسموح.') };
  const { data, error } = await me.sb.rpc(fn, args);
  if (error) return { error: /not allowed/.test(String(error.message)) ? t('Not allowed.', 'غير مسموح.') : t('Connection problem. Try again.', 'مشكلة في الاتصال. حاول مرة أخرى.') };
  return { data: data || {} };
}
export async function questPracticeBegin(world) { return practiceCall('quest_practice_begin', { p_world: world }); }
export async function questPracticeDoor(world, level) {
  const r = await practiceCall('quest_practice_door', { p_world: world, p_level: int(level, 1, 100000, 1) });
  const img = r.data?.question?.img;
  if (r.data?.question) {
    delete r.data.question.img;
    if (img) r.data.question.imgUrl = (await signMany('quest-media', [img], 900))[img] || null;
  }
  return r;
}
export async function questPracticeAnswer(world, question, pick) {
  if (!UUID.test(String(question)) || !isWorld(world)) return { error: 'bad' };
  return practiceCall('quest_practice_answer', { p_question: question, p_pick: Number.isInteger(pick) ? pick : null });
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
const PIC = /^(academy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;
// a picture must sit in this world's own folder (academy/ or <course id>/)
const picOf = (w, v) => { const p = String(v || '').trim(); return PIC.test(p) && p.startsWith(`${w.subject || 'academy'}/`) ? p : null; };
async function dropPics(sb, paths) { const l = paths.filter(Boolean); if (l.length) { try { await sb.storage.from('quest-media').remove(l); } catch { /* best effort */ } } }

function readQuestion(fd, t, w) {
  const question = str(fd, 'question', 600);
  const image = picOf(w, fd.get('image'));
  const all = [0, 1, 2, 3, 4, 5].map((i) => str(fd, `opt${i}`, 300));
  const picked = int(fd.get('answer'), 0, 5, 0);
  const options = all.filter(Boolean);
  if ((question.length < 2 && !image) || options.length < 2) return { error: t('Write the question (or add its picture) and at least two choices.', 'اكتب السؤال (أو أضف صورته) واختيارين على الأقل.') };
  if (!all[picked]) return { error: t('The choice marked as right is empty.', 'الاختيار المحدد كإجابة صحيحة فارغ.') };
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return { error: t('Two choices are the same.', 'يوجد اختياران متطابقان.') };
  return { row: { question, image, options, answer: all.slice(0, picked).filter(Boolean).length,
    explain: str(fd, 'explain', 600) || null, seconds: int(fd.get('seconds'), 5, 300, 30), active: fd.get('active') !== 'off' } };
}
const trackOf = (fd) => { const u = String(fd.get('track') || ''); return UUID.test(u) ? u : null; };

export async function saveQuestion(_p, fd) {
  const { t } = await getT();
  const w = await worldFor(fd);
  if (!w) return { error: t('Not allowed.', 'غير مسموح.') };
  const r = readQuestion(fd, t, w);
  if (r.error) return r;
  const row = { ...r.row, subject_id: w.subject, university_id: w.subject ? null : trackOf(fd) };
  const id = String(fd.get('id') || '');
  let old = null;
  if (UUID.test(id)) ({ data: old } = await w.sb.from('quest_questions').select('image').eq('id', id).maybeSingle());
  const { error } = UUID.test(id)
    ? await w.sb.from('quest_questions').update(row).eq('id', id)
    : await w.sb.from('quest_questions').insert(row);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  if (old?.image && old.image !== row.image) await dropPics(w.sb, [old.image]);
  back();
  return { ok: t('Saved.', 'تم الحفظ.') };
}

export async function deleteQuestion(fd) {
  const w = await worldFor(fd);
  if (!w) return;
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) {
    const { data } = await w.sb.from('quest_questions').delete().eq('id', id).select('image');
    await dropPics(w.sb, (data || []).map((x) => x.image));
  }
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
  // pictures chosen with the import were already uploaded from the phone: { file name: stored path }
  let pics = {};
  try { const j = JSON.parse(String(fd.get('images') || '{}')); if (j && typeof j === 'object') pics = j; } catch { pics = {}; }
  const picBy = Object.fromEntries(Object.entries(pics).map(([k, v]) => [picKey(k), picOf(w, v)]).filter(([, v]) => v));
  const rows = [];
  items.forEach((q, i) => {
    const image = q.image ? picBy[q.image] : null;
    if (q.image && !image) { errors.push(t(`question ${i + 1}: picture "${q.image}" was not chosen`, `السؤال ${i + 1}: لم يتم اختيار الصورة «${q.image}»`)); return; }
    rows.push({ ...q, image, seconds: q.seconds || seconds, subject_id: w.subject, university_id: track, active: true });
  });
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
    quest_prize_image: PRIZE_PIC.test(String(fd.get('prize_image') || '')) ? String(fd.get('prize_image')) : null,
  }).eq('id', true);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/quest'); revalidatePath('/quest'); revalidatePath('/dashboard');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// ---------------------------------------------------------------- more prizes (the admin): for the whole academy or one course
export async function saveQuestPrize(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const scope = String(fd.get('scope') || '');
  const until = String(fd.get('until') || '');
  const pic = String(fd.get('image') || '').trim();
  const title = str(fd, 'title', 160);
  if (!title) return { error: t('Write the prize.', 'اكتب الجائزة.') };
  if (scope && !UUID.test(scope)) return { error: t('Choose the course again.', 'اختر الكورس مرة أخرى.') };
  const row = {
    subject_id: scope || null,
    place: int(fd.get('place'), 1, 10, 1),
    title,
    details: str(fd, 'details', 600) || null,
    image_path: PRIZE_PIC.test(pic) ? pic : null,
    until: /^\d{4}-\d{2}-\d{2}$/.test(until) ? until : null,
    live: fd.get('live') !== 'off',
  };
  const { error } = UUID.test(id)
    ? await sb.from('quest_prizes').update(row).eq('id', id)
    : await sb.from('quest_prizes').insert(row);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/quest'); revalidatePath('/quest'); revalidatePath('/dashboard');
  return { ok: t('Saved. Students see it on the game page.', 'تم الحفظ. يراها الطلاب في صفحة اللعبة.') };
}
// show / hide / delete
export async function questPrizeAction(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || ''); const act = String(fd.get('act') || '');
  if (!UUID.test(id)) return;
  if (act === 'del') await sb.from('quest_prizes').delete().eq('id', id);
  else if (act === 'on' || act === 'off') await sb.from('quest_prizes').update({ live: act === 'on' }).eq('id', id);
  revalidatePath('/staff/quest'); revalidatePath('/quest'); revalidatePath('/dashboard');
}

// ---------------------------------------------------------------- paid game entry (students with no course)
// the student: "I sent the transfer". The database checks everything (setting on, no course, limit, one waiting).
export async function requestQuestPass(_p, fd) {
  const me = await student();
  const { t } = await getT();
  if (!me) return { error: t('Not allowed.', 'غير مسموح.') };
  const { data, error } = await me.sb.rpc('quest_pass_request', { p_ref: str(fd, 'ref', 120) });
  if (error) {
    const m = String(error.message || '');
    if (/pass pending/.test(m)) return { error: t('Your request is already waiting for approval.', 'طلبك بالفعل في انتظار الموافقة.') };
    if (/pass active/.test(m)) return { error: t('Your game entry is already open.', 'دخول اللعبة مفتوح لك بالفعل.') };
    if (/pass limit/.test(m)) return { error: t('You have reached the number of paid entries allowed.', 'وصلت إلى عدد مرات الدخول المدفوع المسموح بها.') };
    if (/has course/.test(m)) return { error: t('You already have a course, so the game with questions is open for you.', 'لديك كورس بالفعل، لذلك اللعبة بالأسئلة متاحة لك.') };
    if (/pass off/.test(m)) return { error: t('Paid entry is not open right now.', 'الدخول المدفوع غير متاح حاليًا.') };
    return { error: t('Could not send. Try again.', 'تعذر الإرسال. حاول مرة أخرى.') };
  }
  if (data) {
    const name = me.profile.full_name || ''; const code = me.profile.student_code || '';
    after(async () => {
      const ad = supabaseAdmin();
      const { data: who } = await ad.from('profiles').select('id').in('role', ['admin', 'manager']).eq('blocked', false).limit(30);
      await pushTo((who || []).map((x) => x.id), { title: 'طلب دخول اللعبة · Game entry', body: `${name}${code ? ` · ${code}` : ''}`, url: '/staff/quest-pass', tag: 'quest-pass' });
    });
  }
  revalidatePath('/quest'); revalidatePath('/staff/quest-pass');
  return { ok: t('Sent. Now send the transfer screenshot as shown below; the team will open the game for you after checking it.', 'تم الإرسال. أرسل الآن صورة التحويل كما هو موضح بالأسفل، وسيفتح لك الفريق اللعبة بعد المراجعة.') };
}

// the admin or the admin team: approve or decline a paid entry
export async function decideQuestPass(fd) {
  const { sb } = await requireAdminOrManager();
  const id = String(fd.get('id') || ''); const to = String(fd.get('to') || '');
  if (!UUID.test(id) || !['approved', 'rejected'].includes(to)) return;
  const { error } = await sb.rpc('quest_pass_decide', { p_id: id, p_to: to });
  if (!error && to === 'approved') {
    after(async () => {
      const { data: row } = await supabaseAdmin().from('quest_passes').select('student_id').eq('id', id).maybeSingle();
      if (row) await pushTo([row.student_id], { title: 'تحدّي BoUdy', body: 'تم فتح اللعبة بالأسئلة لك. العب الآن وادخل السحب على الجائزة.', url: '/quest', tag: 'quest-pass' });
    });
  }
  revalidatePath('/staff/quest-pass'); revalidatePath('/quest');
}

// the admin: price, where to pay, where to send the screenshot, times allowed
export async function saveQuestPassSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const { error } = await sb.from('fun_settings').update({
    quest_pass_on: fd.get('on') === 'on',
    quest_pass_price: int(fd.get('price'), 0, 100000, 30),
    quest_pass_wallet: str(fd, 'wallet', 300) || null,
    quest_pass_proof: str(fd, 'proof', 300) || null,
    quest_pass_max: int(fd.get('max'), 1, 50, 1),
  }).eq('id', true);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/quest-pass'); revalidatePath('/quest');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// ---------------------------------------------------------------- the academy's rival (admin only, at most 2)
const RIVAL_PIC = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;
export async function saveRival(_p, fd) {
  const { sb, user } = await requireAdmin();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const w = String(fd.get('world') || ACADEMY);
  const pic = String(fd.get('avatar') || '').trim();
  const code = str(fd, 'code', 30);
  if (!code) return { error: t('Write the rival\'s code.', 'اكتب كود المنافس.') };
  if (!isWorld(w)) return { error: t('Not allowed.', 'غير مسموح.') };
  const row = {
    code, name: str(fd, 'name', 60) || null, world: w,
    avatar_path: RIVAL_PIC.test(pic) && pic.startsWith(`${user.id}/`) ? pic : (pic ? undefined : null),
    margin: int(fd.get('margin'), 0, 100000, 150),
    step: int(fd.get('step'), 1, 100000, 50),
    every_min: int(fd.get('every'), 5, 1440, 60),
  };
  if (row.avatar_path === undefined) delete row.avatar_path;
  const sc = String(fd.get('score') ?? '');
  if (sc !== '' && sc !== String(fd.get('score0') ?? '')) row.score = int(sc, 0, 100000000, 0);
  const { error } = UUID.test(id)
    ? await sb.from('quest_rivals').update(row).eq('id', id)
    : await sb.from('quest_rivals').insert(row);
  if (error) return { error: /two rivals/.test(error.message) ? t('Two rivals at most.', 'منافسان اثنان كحد أقصى.') : t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/quest'); revalidatePath('/quest');
  return { ok: t('Saved.', 'تم الحفظ.') };
}
// on / off / continue / delete
export async function rivalAction(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || ''); const act = String(fd.get('act') || '');
  if (!UUID.test(id)) return;
  const now = new Date().toISOString();
  if (act === 'on') await sb.from('quest_rivals').update({ active: true, waiting: false, stepped_at: now }).eq('id', id);
  else if (act === 'off') await sb.from('quest_rivals').update({ active: false }).eq('id', id);
  else if (act === 'go') await sb.from('quest_rivals').update({ waiting: false, stepped_at: now }).eq('id', id);
  else if (act === 'del') await sb.from('quest_rivals').delete().eq('id', id);
  revalidatePath('/staff/quest'); revalidatePath('/quest'); revalidatePath('/staff/game-settings');
}

// ---------------------------------------------------------------- the course's teacher (or the admin): streaks for his game, and the duels
export async function saveCourseStreaks(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const subject = String(fd.get('world') || '');
  if (!UUID.test(subject)) return { error: t('Choose the course again.', 'اختر الكورس مرة أخرى.') };
  const q = String(fd.get('quest_streaks') ?? '').trim();
  const { error } = await sb.rpc('set_course_streaks', {
    p_subject: subject,
    p_quest: q === '' ? null : int(q, 0, 1000, 0),
    p_duels: fd.get('duels_on') === 'on',
    p_duel: int(fd.get('duel_streaks'), 0, 1000, 5),
  });
  if (error) return { error: /not allowed/.test(error.message) ? t('Only the course teacher can change this.', 'هذا الإعداد لمدرس الكورس فقط.') : t('Could not save. Run the round 28 SQL file first.', 'تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 28 أولًا.') };
  revalidatePath('/staff/quest'); revalidatePath('/duels'); revalidatePath('/quest');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// the visitor leaves the free game (the join details show after this)
export async function questLeave(world) {
  const r = await call('quest_leave', { p_world: world });
  revalidatePath('/quest');
  return r;
}

// the admin: the transfer numbers shown to students (cash wallets, InstaPay), the lines at the doors of the free game, and its lives
export async function saveJoinSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const pitch = String(fd.get('pitch') || '').split('\n').map((x) => x.trim().slice(0, 200)).filter(Boolean).slice(0, 20).join('\n');
  const { error } = await sb.from('fun_settings').update({
    pay_cash: str(fd, 'pay_cash', 300) || null,
    pay_instapay: str(fd, 'pay_instapay', 300) || null,
    quest_pitch: pitch || null,
    trial_lives: int(fd.get('trial_lives'), 1, 10, 3),
  }).eq('id', true);
  if (error) return { error: t('Could not save. Run the round 28 SQL file first.', 'تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 28 أولًا.') };
  revalidatePath('/staff/quest-pass'); revalidatePath('/quest'); revalidatePath('/support');
  return { ok: t('Saved.', 'تم الحفظ.') };
}
