import { paymentsEnabled } from '@/lib/site';

export const studentNav = (lang = 'en') => {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return [
    { href: '/dashboard', label: t('Home', 'الرئيسية'), icon: 'home' },
    { href: '/subjects', label: t('Courses', 'الكورسات'), icon: 'book' },
    { href: '/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
    { href: '/ask', label: t('Messages', 'الرسائل'), icon: 'chat' },
    { href: '/support', label: t('Support', 'الدعم'), icon: 'help' },
    { href: '/account', label: t('Profile', 'الملف الشخصي'), icon: 'user' },
  ];
};

// perms: the assistant's switches (pdf / grade / video), when known
export function staffNav(p, perms, lang = 'en') {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  const role = p?.role;
  const teacher = role === 'teacher' || role === 'admin';
  const viewer = teacher || role === 'manager';
  const tasks = role === 'assistant' && perms && (perms.can_upload_pdf || perms.can_upload_video || perms.can_grade);
  // the science assistant sees only his home and the students' messages (plus a job the admin switched on for him)
  if (role === 'assistant') {
    return [
      { href: '/staff', label: t('Home', 'الرئيسية'), icon: 'home' },
      { href: '/staff/chats', label: t('Student messages', 'رسائل الطلاب'), icon: 'chat' },
      perms?.can_grade && { href: '/staff/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
      tasks && { href: '/staff/tasks', label: t('My tasks', 'مهامي'), icon: 'task' },
    ].filter(Boolean);
  }
  return [
    { href: '/staff', label: t('Overview', 'نظرة عامة'), icon: 'grid' },
    viewer && { href: '/staff/subjects', label: role === 'teacher' ? t('My courses', 'كورساتي') : t('Courses', 'الكورسات'), icon: 'layers' },
    teacher && paymentsEnabled() && { href: '/staff/payments', label: t('Payments', 'المدفوعات'), icon: 'money' },
    (viewer || (role === 'assistant' && perms?.can_grade)) && { href: '/staff/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
    viewer && { href: '/staff/students', label: t('Students', 'الطلاب'), icon: 'users' },
    (role === 'admin' || role === 'manager') && { href: '/staff/signups', label: t('New sign-ups', 'التسجيلات الجديدة'), icon: 'check' },
    tasks && { href: '/staff/tasks', label: t('My tasks', 'مهامي'), icon: 'task' },
    { href: '/staff/chats', label: t('Chats', 'المحادثات'), icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/broadcast', label: t('Message students', 'رسالة للطلاب'), icon: 'megaphone' },
    (role === 'admin' || role === 'manager') && { href: '/staff/prints', label: t('Print requests', 'طلبات الطباعة'), icon: 'print' },
    (role === 'admin' || role === 'manager') && { href: '/staff/approvals', label: role === 'admin' ? t('Approvals', 'الموافقات') : t('My requests', 'طلباتي'), icon: 'check' },
    role === 'admin' && { href: '/staff/accounts', label: t('Accounts', 'الحسابات'), icon: 'key' },
    (role === 'admin' || role === 'manager') && { href: '/staff/pay', label: t('Assistant pay', 'مستحقات المساعدين'), icon: 'money' },
    (role === 'admin' || role === 'manager') && { href: '/staff/review', label: t('Chat review', 'مراجعة المحادثات'), icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/team', label: t('Team', 'الفريق'), icon: 'team' },
    (role === 'admin' || role === 'manager') && { href: '/staff/shifts', label: t('Working hours', 'مواعيد العمل'), icon: 'clock' },
    (role === 'admin' || role === 'manager') && { href: '/sales', label: t('Sales', 'المبيعات'), icon: 'megaphone' },
    (role === 'admin' || role === 'manager') && { href: '/sales/inquiries', label: t('Visitor questions', 'أسئلة الزوار'), icon: 'help' },
    role === 'admin' && { href: '/staff/support', label: t('Support numbers', 'أرقام الدعم'), icon: 'help' },
    role === 'admin' && { href: '/staff/test', label: t('Test mode', 'وضع التجربة'), icon: 'eye' },
    { href: '/support', label: t('Support page', 'صفحة الدعم'), icon: 'help' },
  ].filter(Boolean);
}

export const salesNav = (p, lang = 'en') => {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return [
    { href: '/sales', label: t('Sales', 'المبيعات'), icon: 'megaphone' },
    { href: '/sales/inquiries', label: t('Visitor questions', 'أسئلة الزوار'), icon: 'help' },
  ];
};
