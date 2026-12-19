import { paymentsEnabled } from '@/lib/site';
import { mgrOn, mgrKeyOf } from '@/lib/mgr';

export const studentNav = (lang = 'en') => {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return [
    { href: '/dashboard', label: t('Home', 'الرئيسية'), icon: 'home' },
    { href: '/subjects', label: t('Courses', 'الكورسات'), icon: 'book' },
    { href: '/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
    { href: '/ask', label: t('Messages', 'الرسائل'), icon: 'chat' },
    { href: '/fun', label: t('Streaks & prizes', 'الاستريكات والجوائز'), icon: 'fire' },
    { href: '/quest', label: t('BoUdy Quest', 'تحدّي BoUdy'), icon: 'game' },
    { href: '/duels', label: t('Duels', 'التحديات'), icon: 'flag' },
    { href: '/invite', label: t('Invite a friend', 'ادعُ صاحبك'), icon: 'users' },
    { href: '/support', label: t('Support', 'الدعم'), icon: 'help' },
    { href: '/account', label: t('Profile', 'الملف الشخصي'), icon: 'user' },
  ];
};

// The admin's two menus. mode 'teach': his own teaching, short and simple. mode 'manage': running the academy, in groups.
function adminNav(mode, t) {
  if (mode === 'teach') {
    return [
      { href: '/staff/teach', label: t('My teaching', 'التدريس'), icon: 'home' },
      { href: '/staff/subjects?mine=1', label: t('My courses', 'كورساتي'), icon: 'layers' },
      { href: '/staff/chats?mine=1', label: t('My students\' messages', 'رسائل طلابي'), icon: 'chat' },
      { href: '/staff/lesson/new', label: t('New lesson', 'درس جديد'), icon: 'play' },
      { href: '/staff/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
      { href: '/staff/submissions', label: t('Homework hand-ins', 'تسليمات الواجب'), icon: 'task' },
      { href: '/staff/fun', label: t('Fun learning & prizes', 'التعلم الممتع والجوائز'), icon: 'star' },
      { href: '/staff/quest', label: t('BoUdy Quest', 'تحدّي BoUdy'), icon: 'game' },
      { href: '/staff/tasks', label: t('My tasks', 'مهامي'), icon: 'flag' },
      { href: '/staff/requests?mine=1', label: t('Access requests', 'طلبات فتح الكورسات'), icon: 'key' },
      { href: '/staff/prints', label: t('Print requests', 'طلبات الطباعة'), icon: 'print' },
      { href: '/staff/views', label: t('Extra video views', 'طلبات مشاهدات إضافية'), icon: 'play' },
      paymentsEnabled() && { href: '/staff/payments', label: t('Payments', 'المدفوعات'), icon: 'money' },
    ].filter(Boolean);
  }
  return [
    { href: '/staff', label: t('Overview', 'نظرة عامة'), icon: 'grid' },
    { head: t('Students', 'الطلاب') },
    { href: '/staff/signups', label: t('New sign-ups', 'التسجيلات الجديدة'), icon: 'check' },
    { href: '/staff/students', label: t('Student list', 'قائمة الطلاب'), icon: 'users' },
    { href: '/staff/requests', label: t('Access requests', 'طلبات فتح الكورسات'), icon: 'key' },
    { href: '/staff/prints', label: t('Print requests', 'طلبات الطباعة'), icon: 'print' },
    { href: '/staff/views', label: t('Extra video views', 'طلبات مشاهدات إضافية'), icon: 'play' },
    { href: '/staff/quest-pass', label: t('Game entry requests', 'طلبات دخول اللعبة'), icon: 'game' },
    { href: '/staff/broadcast', label: t('Academy messages', 'رسائل الأكاديمية'), icon: 'megaphone' },
    { href: '/staff/emails', label: t('Academy e-mails', 'رسائل البريد'), icon: 'mail' },
    { href: '/sales/inquiries', label: t('Visitor questions', 'أسئلة الزوار'), icon: 'help' },
    { head: t('Team', 'الفريق') },
    { href: '/staff/work', label: t('Tasks', 'المهام'), icon: 'flag' },
    { href: '/staff/team', label: t('Team members', 'أعضاء الفريق'), icon: 'team' },
    { href: '/staff/activity', label: t('Team activity', 'نشاط الفريق'), icon: 'eye' },
    { href: '/staff/review', label: t('Chat review', 'مراجعة المحادثات'), icon: 'chat' },
    { href: '/staff/uploads', label: t('Scientific team uploads', 'رفع التيم العلمي'), icon: 'task' },
    { href: '/staff/pay', label: t('Team pay', 'مستحقات الفريق'), icon: 'money' },
    { href: '/staff/pay-requests', label: t('Bonus and deduction requests', 'طلبات البونص والخصم'), icon: 'money' },
    { href: '/staff/shifts', label: t('Working hours', 'مواعيد العمل'), icon: 'clock' },
    { href: '/staff/approvals', label: t('Approvals', 'الموافقات'), icon: 'check' },
    { head: t('Academy', 'الأكاديمية') },
    { href: '/staff/subjects', label: t('All courses', 'كل الكورسات'), icon: 'layers' },
    { href: '/staff/links', label: t('Course links', 'روابط الكورسات'), icon: 'play' },
    { href: '/staff/chats', label: t('All chats', 'كل المحادثات'), icon: 'chat' },
    { href: '/staff/universities', label: t('Universities', 'الجامعات'), icon: 'book' },
    { href: '/staff/faculties', label: t('Faculties', 'الكليات'), icon: 'school' },
    { href: '/staff/promos', label: t('Promo codes', 'أكواد الخصم'), icon: 'tag' },
    { href: '/staff/fun', label: t('Fun learning', 'التعلم الممتع'), icon: 'star' },
    // round 31: the game's two pages side by side («جرّب اللعبة» is the Try button on «تحدّي BoUdy» for the admin)
    { href: '/staff/quest', label: t('BoUdy Quest', 'تحدّي BoUdy'), icon: 'game' },
    { href: '/staff/game-settings', label: t('Game settings', 'إعدادات اللعبة'), icon: 'game' },
    { href: '/staff/finance', label: t('Finances', 'المعاملات المالية'), icon: 'money' },
    paymentsEnabled() && { href: '/staff/payments', label: t('Payments', 'المدفوعات'), icon: 'money' },
    { href: '/staff/invite', label: t('Invite a friend', 'ادعُ صاحبك'), icon: 'users' },
    { head: t('Settings', 'الإعدادات') },
    { href: '/staff/accounts', label: t('Accounts', 'الحسابات'), icon: 'key' },
    { href: '/staff/support', label: t('Support numbers', 'أرقام الدعم'), icon: 'help' },
    { href: '/staff/test', label: t('Test mode', 'وضع التجربة'), icon: 'eye' },
  ].filter(Boolean);
}

// perms: the assistant's switches (pdf / grade / video), when known. mode: the admin's mode ('manage' | 'teach').
export function staffNav(p, perms, lang = 'en', mode = 'manage') {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  const role = p?.role;
  if (role === 'admin') return adminNav(mode, t);
  const teacher = role === 'teacher' || role === 'admin';
  const viewer = teacher || role === 'manager';
  // the science assistant sees only his home and the students' messages (plus a job the admin switched on for him)
  if (role === 'assistant') {
    return [
      { href: '/staff', label: t('Home', 'الرئيسية'), icon: 'home' },
      { href: '/staff/chats', label: t('Student messages', 'رسائل الطلاب'), icon: 'chat' },
      { href: '/staff/inbox', label: t('Academy messages', 'رسائل الأكاديمية'), icon: 'megaphone' },
      perms?.can_grade && { href: '/staff/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
      perms?.can_grade && { href: '/staff/submissions', label: t('Homework hand-ins', 'تسليمات الواجب'), icon: 'task' },
      { href: '/staff/tasks', label: t('My tasks', 'مهامي'), icon: 'flag' },
    ].filter(Boolean);
  }
  return [
    { href: '/staff', label: t('Overview', 'نظرة عامة'), icon: 'grid' },
    viewer && { href: '/staff/subjects', label: role === 'teacher' ? t('My courses', 'كورساتي') : t('Courses', 'الكورسات'), icon: 'layers' },
    teacher && paymentsEnabled() && { href: '/staff/payments', label: t('Payments', 'المدفوعات'), icon: 'money' },
    (viewer || (role === 'assistant' && perms?.can_grade)) && { href: '/staff/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
    teacher && { href: '/staff/submissions', label: t('Homework hand-ins', 'تسليمات الواجب'), icon: 'task' },
    teacher && { href: '/staff/finance', label: t('My earnings', 'أرباحي'), icon: 'money' },
    viewer && { href: '/staff/students', label: t('Students', 'الطلاب'), icon: 'users' },
    (role === 'admin' || role === 'manager') && { href: '/staff/signups', label: t('New sign-ups', 'التسجيلات الجديدة'), icon: 'check' },
    (role === 'admin' || role === 'manager') && { href: '/staff/quest-pass', label: t('Game entry requests', 'طلبات دخول اللعبة'), icon: 'game' },
    role === 'manager' && { href: '/staff/game', label: t('Try the game', 'جرّب اللعبة'), icon: 'play' },
    viewer && { href: '/staff/requests', label: t('Access requests', 'طلبات فتح الكورسات'), icon: 'key' },
    (role === 'teacher' || role === 'manager') && { href: '/staff/prints', label: t('Print requests', 'طلبات الطباعة'), icon: 'print' },
    viewer && { href: '/staff/views', label: t('Extra video views', 'طلبات مشاهدات إضافية'), icon: 'play' },
    { href: '/staff/tasks', label: t('My tasks', 'مهامي'), icon: 'flag' },
    role === 'teacher' && { href: '/staff/work', label: t('Tasks for my scientific team', 'مهام التيم العلمي للمادة'), icon: 'flag' },
    role === 'teacher' && { href: '/staff/preview', label: t('Student view', 'منظور الطالب'), icon: 'eye' },
    teacher && { href: '/staff/fun', label: t('Fun learning & prizes', 'التعلم الممتع والجوائز'), icon: 'star' },
    teacher && { href: '/staff/quest', label: t('BoUdy Quest', 'تحدّي BoUdy'), icon: 'game' },
    { href: '/staff/chats', label: t('Chats', 'المحادثات'), icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/broadcast', label: t('Academy messages', 'رسائل الأكاديمية'), icon: 'megaphone' },
    role !== 'admin' && { href: '/staff/inbox', label: t('Messages from the academy', 'رسائل من الأكاديمية'), icon: 'megaphone' },
    (role === 'admin' || role === 'manager') && { href: '/staff/approvals', label: role === 'admin' ? t('Approvals', 'الموافقات') : t('My requests', 'طلباتي'), icon: 'check' },
    role === 'admin' && { href: '/staff/accounts', label: t('Accounts', 'الحسابات'), icon: 'key' },
    role === 'manager' && { href: '/staff/work', label: t('Team tasks', 'مهام الفريق'), icon: 'flag' },
    role === 'manager' && { href: '/staff/pay-requests', label: t('Bonus and deduction requests', 'طلبات البونص والخصم'), icon: 'money' },
    (role === 'admin' || role === 'manager') && { href: '/staff/review', label: t('Chat review', 'مراجعة المحادثات'), icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/team', label: t('Team', 'الفريق'), icon: 'team' },
    (role === 'admin' || role === 'manager') && { href: '/staff/shifts', label: t('Working hours', 'مواعيد العمل'), icon: 'clock' },
    (role === 'admin' || role === 'manager') && { href: '/staff/invite', label: t('Invite a friend', 'ادعُ صاحبك'), icon: 'users' },
    (role === 'admin' || role === 'manager') && { href: '/sales/inquiries', label: t('Visitor questions', 'أسئلة الزوار'), icon: 'help' },
    role === 'admin' && { href: '/staff/support', label: t('Support numbers', 'أرقام الدعم'), icon: 'help' },
    role === 'admin' && { href: '/staff/test', label: t('Test mode', 'وضع التجربة'), icon: 'eye' },
    { href: '/support', label: t('Support page', 'صفحة الدعم'), icon: 'help' },
  ].filter(Boolean).filter((it) => {
    // the admin assistant sees only the parts the admin left on
    if (role !== 'manager' || !it.href) return true;
    const key = mgrKeyOf(it.href.split('?')[0]);
    return !key || mgrOn(perms, key);
  });
}

export const salesNav = (p, lang = 'en') => {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return [
    { href: '/sales', label: t('Sales', 'المبيعات'), icon: 'megaphone' },
    { href: '/sales/inquiries', label: t('Visitor questions', 'أسئلة الزوار'), icon: 'help' },
  ];
};
