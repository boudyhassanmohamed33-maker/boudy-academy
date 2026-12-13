// Extra content under a lecture, a review or a book (table content_items)
export const ITEM_KIND = {
  video: ['Video', 'فيديو'],
  sheet: ['Sheet (PDF)', 'شيت (PDF)'],
  solution_pdf: ['Solution (PDF)', 'الحل (PDF)'],
  solution_video: ['Solution video', 'فيديو الحل'],
  questions: ['Questions (PDF)', 'الأسئلة (PDF)'],
  answers: ['Answers (PDF)', 'الإجابات (PDF)'],
  homework: ['Homework', 'الواجب'],
  homework_solution: ['Homework solution', 'حل الواجب'],
  homework_video: ['Homework solution video', 'فيديو حل الواجب'],
};
export const ITEM_ICON = { video: '▶', sheet: '📄', solution_pdf: '✅', solution_video: '🎬', questions: '❓', answers: '📝', homework: '📌', homework_solution: '✔️', homework_video: '🎥' };
export const VIDEO_ITEM = ['video', 'solution_video', 'homework_video'];
export const KINDS_FOR = {
  lesson: ['video', 'sheet', 'homework', 'homework_solution', 'homework_video', 'solution_pdf', 'solution_video'],
  review: ['video', 'sheet', 'questions', 'answers', 'solution_video', 'solution_pdf'],
  material: ['sheet', 'video', 'solution_pdf', 'solution_video'],
};
export const itemLabel = (it, t) => it.title || t(...(ITEM_KIND[it.kind] || ['File', 'ملف']));
// where a student opens an item
export const itemHref = (it) => (VIDEO_ITEM.includes(it.kind) ? `/watch/item/${it.id}` : `/read/item/${it.id}`);
