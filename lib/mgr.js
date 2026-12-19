// The admin assistant's switches. The admin turns each part on or off for every admin assistant on the Team page.
// A part that is off disappears from the menu and its pages answer "closed".
// Parts marked off: true start closed until the admin opens them (they are admin powers given on purpose).
export const MGR_PERMS = [
  { key: 'courses', en: 'Courses (view)', ar: 'الكورسات (عرض)', paths: ['/staff/subjects', '/staff/content'] },
  { key: 'exams', en: 'Exams and homework (view)', ar: 'الاختبارات والواجبات (عرض)', paths: ['/staff/exams', '/staff/submissions'] },
  { key: 'students', en: 'Students (and reopening a held account)', ar: 'الطلاب (وإعادة فتح حساب موقوف)', paths: ['/staff/students'] },
  { key: 'signups', en: 'New sign-ups', ar: 'التسجيلات الجديدة', paths: ['/staff/signups'] },
  { key: 'quest_pass', en: 'Game entry requests', ar: 'طلبات دخول اللعبة', paths: ['/staff/quest-pass'] },
  { key: 'requests', en: 'Access requests and extra video views', ar: 'طلبات فتح الكورسات ومشاهدات إضافية', paths: ['/staff/requests', '/staff/views'] },
  { key: 'chats', en: 'Chats', ar: 'المحادثات', paths: ['/staff/chats'] },
  { key: 'broadcast', en: 'Academy messages', ar: 'رسائل الأكاديمية', paths: ['/staff/broadcast'] },
  { key: 'approvals', en: 'My requests to the admin', ar: 'طلباتي للمدير', paths: ['/staff/approvals'] },
  { key: 'review', en: 'Chat review', ar: 'مراجعة المحادثات', paths: ['/staff/review'] },
  { key: 'team', en: 'Team', ar: 'الفريق', paths: ['/staff/team'] },
  { key: 'shifts', en: 'Working hours', ar: 'مواعيد العمل', paths: ['/staff/shifts'] },
  { key: 'inquiries', en: 'Visitor questions', ar: 'أسئلة الزوار', paths: ['/sales/inquiries'] },
  { key: 'invite', en: 'Invite a friend (results)', ar: 'ادعُ صاحبك (النتائج)', paths: ['/staff/invite'] },
  { key: 'prints', en: 'Print requests (approve or decline)', ar: 'طلبات الطباعة (قبول أو رفض)', paths: ['/staff/prints'], off: true },
  { key: 'lesson_view', en: 'Watch a lesson once and read its PDF', ar: 'مشاهدة الحصة مرة واحدة وقراءة ملفها', paths: [], off: true },
];

// is this part on? row = the manager_perms.perms object (or null)
export function mgrOn(perms, key) {
  const v = perms && typeof perms === 'object' ? perms[key] : undefined;
  if (typeof v === 'boolean') return v;
  return !MGR_PERMS.find((p) => p.key === key)?.off;
}

// Money and the admin's private settings: closed to the admin team whatever their switches say
// (each page checks again on the server, and the database hides the money itself).
export const MGR_NEVER = ['/staff/pay', '/staff/finance', '/staff/payments', '/staff/promos', '/staff/accounts', '/staff/emails',
  '/staff/support', '/staff/test', '/staff/uploads', '/staff/activity', '/staff/teachers', '/staff/questions', '/staff/game-settings', '/staff/links'];
export const mgrNever = (path) => MGR_NEVER.some((x) => path === x || path.startsWith(x + '/'));

// which switch guards this page (null = always open: home, my tasks, inbox, support...)
export function mgrKeyOf(path) {
  for (const p of MGR_PERMS) if (p.paths.some((x) => path === x || path.startsWith(x + '/'))) return p.key;
  return null;
}
