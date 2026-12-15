// Fun learning: names shared by the teacher's editor, the lesson page and the student's points page.
export const LABS = ['control', 'plot', 'conv'];

export const KIND_LABEL = {
  quiz: ['Multiple choice', 'اختيار من متعدد'],
  truefalse: ['True or false', 'صح أم خطأ'],
  match: ['Match the pairs', 'توصيل'],
  order: ['Put the words in order', 'رتّب الكلمات'],
  spell: ['Spell the word', 'تهجئة الكلمة'],
  lab: ['Interactive lab', 'معمل تفاعلي'],
};

export const LAB_LABEL = {
  control: ['Control: step response (gain, damping)', 'التحكم: استجابة الخطوة (الكسب والتخميد)'],
  plot: ['Math: graph of a function', 'رياضيات: رسم دالة'],
  conv: ['Signals & systems: sine waves and sampling', 'الإشارات والنظم: الموجات الجيبية وأخذ العينات'],
};

export const PLACE_LABEL = {
  before: ['Before the video', 'قبل الفيديو'],
  during: ['Inside the video', 'داخل الفيديو'],
  after: ['After the video', 'بعد الفيديو'],
};

export const BADGES = {
  first: ['🌱', 'First streaks', 'أول استريكات'],
  ten_lessons: ['📚', '10 lessons watched', 'شاهد 10 دروس'],
  sharp: ['🎯', '25 right answers', '25 إجابة صحيحة'],
  week_streak: ['📅', '7 days in a row', '7 أيام متتالية'],
  points500: ['💎', '500 streaks', '500 استريك'],
  top_week: ['🏆', 'Top of a course this week', 'الأول في كورس هذا الأسبوع'],
};

export const mmss = (s) => `${Math.floor((s || 0) / 60)}:${String((s || 0) % 60).padStart(2, '0')}`;
