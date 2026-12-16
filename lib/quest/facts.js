// The academy facts shown in the free game: one line each, written "عربي || English" (or one language only).
// The admin edits them on the game settings page; these are used only while the list there is empty.
export const DEFAULT_FACTS = [
  ['بنشرح المنهج كله خطوة بخطوة، عشان مفيش حاجة في الامتحان تبقى بره اللي اتشرح لك.', 'We explain the whole course step by step, so nothing in the exam is outside what we taught you.'],
  ['هتفهم وتستمتع: كل درس مشروح بأسلوب بسيط ومن غير حفظ ممل.', 'You will understand and enjoy it: every lesson is explained simply, without boring memorizing.'],
  ['تتفرج على الحصة في الوقت اللي يناسبك، وتحل أسئلة على كل درس عشان تتأكد إنك فهمت.', 'Watch the lesson when it suits you, and answer questions on every lesson to check that you understood.'],
  ['عندك سؤال؟ ابعته في الرسائل والتيم العلمي يرد عليك.', 'Have a question? Send it in the messages and the scientific team answers you.'],
  ['امتحانات قصيرة بعد الدروس تعرّفك مستواك أول بأول.', 'Short exams after the lessons show you where you stand as you go.'],
  ['ملفات كل درس جوه الموقع، تذاكر منها في أي وقت.', 'The files of every lesson are on the site, so you can study from them any time.'],
  ['في الكورس بتكسب 🔥 استريكات من المشاهدة والواجبات والأسئلة، وتبدلها بجوائز.', 'In a course you earn 🔥 streaks for watching, homework and questions, and swap them for prizes.'],
  ['المشتركين في السحب بيجاوبوا عند الأبواب ويطلعوا في الترتيب، والجايزة لأعلى طالب.', 'Draw players answer at the doors and climb the ranking, and the prize goes to the top student.'],
];

// the facts in the reader's language (a line with one language shows as it is)
export function factsFor(text, lang) {
  const rows = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30)
    .map((x) => x.split('||').map((y) => y.trim()));
  const list = rows.length ? rows : DEFAULT_FACTS;
  return list.map(([ar, en]) => (lang === 'ar' ? ar || en : en || ar)).filter(Boolean).map((x) => x.slice(0, 220));
}
