// The academy messages shown in the free game (a student who has no course yet), one at each question door.
// Each message shows to a student once on the same phone or browser; when they have seen them all, the doors show no more.
//
// Two kinds are always in the list (round 31):
//  - 'boudy'  : BoUdy's own word on the revisions (said in a few different ways)
//  - 'streak' : how students collect 🔥 streaks
// The admin's own lines (game settings, written "عربي || English") come between them. While the admin's list is
// empty, DEFAULT_FACTS is used.
export const DEFAULT_FACTS = [
  ['شرح منظم خطوة بخطوة لكل جزء في المنهج، بأسلوب بسيط تفهمه من أول مرة.', 'Clear, step-by-step lessons for every part of the course, explained simply so you get it the first time.'],
  ['حصص مسجلة تتفرج عليها في الوقت اللي يناسبك، وترجع لأي جزء وقت ما تحب.', 'Recorded lessons you watch when it suits you, and go back to any part whenever you like.'],
  ['أسئلة جوه الحصة نفسها، عشان تتأكد إنك فهمت قبل ما تكمّل.', 'Questions inside the lesson itself, so you know you understood before you move on.'],
  ['عندك سؤال؟ ابعته في الرسائل، والتيم العلمي يرد عليك.', 'Got a question? Send it in the messages and the scientific team answers you.'],
  ['امتحانات على الموقع بعد الدروس توريك مستواك أول بأول.', 'Exams on the site after the lessons show you where you stand as you go.'],
  ['ملفات ومذكرات كل درس جوه الموقع، تذاكر منها في أي وقت.', 'The files and notes of every lesson are on the site, ready whenever you study.'],
  ['طلاب الكورسات بيجاوبوا على أسئلة عند الأبواب، ويطلعوا في الترتيب، والجايزة لأعلى طالب.', 'Course students answer questions at the doors and climb the ranking, and the prize goes to the top student.'],
];

// BoUdy's word on the revisions, in his own voice. Keep it to exactly this claim.
const BOUDY = [
  ['امتحانات الكويزات والميدترم والفاينال مش بتخرج عن مراجعاتنا.', 'Quiz, midterm and final exams don\'t go outside our revisions.'],
  ['كويز، ميدترم، فاينال... الامتحان مش بيخرج عن مراجعاتنا.', 'Quiz, midterm, final... the exam doesn\'t go outside our revisions.'],
  ['مراجعاتنا للكويزات والميدترم والفاينال، والامتحان مش بيخرج عنها.', 'Our revisions cover the quizzes, the midterm and the final, and the exam doesn\'t go outside them.'],
];

// how 🔥 streaks are collected (the ways the site really gives them)
const STREAK = [
  ['🔥 الاستريكات بتتجمع من: لعب تحدّي BoUdy، وأسئلة التفاعل اللي بتظهر جوه الحصص، والامتحانات اللي بتقفلها على الموقع وتنجح فيها، والتسليمات زي الشيتات وأي حاجة مطلوبة منك.', '🔥 Streaks come from: playing BoUdy Quest, the interaction questions inside the lessons, the site exams you finish and pass, and your submissions such as sheets and anything you are asked to hand in.'],
  ['🔥 كل إجابة صحيحة عند باب في التحدّي، وكل سؤال تتفاعل معاه جوه الحصة، بيزوّد استريكاتك.', '🔥 Every right answer at a door in the Quest, and every question you answer inside a lesson, adds to your streaks.'],
  ['🔥 خلّص امتحانك على الموقع وانجح فيه، وسلّم الشيتات والمطلوب منك في ميعاده، والاستريكات تتجمع لوحدها.', '🔥 Finish and pass your exams on the site, and hand in your sheets and other work on time, and the streaks add up.'],
];

const pick = ([ar, en], lang) => (lang === 'ar' ? ar || en : en || ar);

// the messages in the reader's language: { kind, text, key }. key stays the same for the same message, so the
// game can remember which ones this student has already read.
export function factsFor(text, lang) {
  const rows = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30)
    .map((x) => x.split('||').map((y) => y.trim()));
  const own = (rows.length ? rows : DEFAULT_FACTS).map((r) => ({ kind: 'academy', text: pick(r, lang) })).filter((x) => x.text);
  const b = BOUDY.map((r) => ({ kind: 'boudy', text: pick(r, lang) }));
  const s = STREAK.map((r) => ({ kind: 'streak', text: pick(r, lang) }));
  // BoUdy's word first, then the streaks, with the academy's own lines spread between them
  const out = [];
  const n = Math.max(b.length, s.length, Math.ceil(own.length / 2));
  for (let i = 0; i < n; i++) {
    if (b[i]) out.push(b[i]);
    if (s[i]) out.push(s[i]);
    out.push(...own.slice(i * 2, i * 2 + 2));
  }
  return out.map((x) => ({ ...x, text: x.text.slice(0, 260), key: keyOf(x.text) }));
}

// a short stable key for a message (its text), so a changed line counts as a new message
function keyOf(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
