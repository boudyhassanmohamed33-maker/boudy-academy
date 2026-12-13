import { paymentsEnabled } from '@/lib/site';

export const studentNav = (lang = 'en') => {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return [
    { href: '/dashboard', label: t('Home', 'الرئيسية'), icon: 'home' },
    { href: '/subjects', label: t('Courses', 'الكورسات'), icon: 'book' },
    { href: '/exams', label: t('Exams', 'الاختبارات'), icon: 'exam' },
    { href: '/ask', label: t('Questions', 'الأسئلة'), icon: 'chat' },
    { href: '/support', label: t('Support', 'الدعم'), icon: 'help' },
    { href: '/account', label: t('Profile', 'الملف الشخصي'), icon: 'user' },
  ];
};

// perms: the assistant's switches (pdf / grade / video), when known
export function staffNav(p, perms) {
  const role = p?.role;
  const teacher = role === 'teacher' || role === 'admin';
  const viewer = teacher || role === 'manager';
  const tasks = role === 'assistant' && perms && (perms.can_upload_pdf || perms.can_upload_video || perms.can_grade);
  return [
    { href: '/staff', label: 'Overview', icon: 'grid' },
    viewer && { href: '/staff/subjects', label: role === 'teacher' ? 'My courses' : 'Courses', icon: 'layers' },
    teacher && paymentsEnabled() && { href: '/staff/payments', label: 'Payments', icon: 'money' },
    (viewer || (role === 'assistant' && perms?.can_grade)) && { href: '/staff/exams', label: 'Exams', icon: 'exam' },
    viewer && { href: '/staff/students', label: 'Students', icon: 'users' },
    tasks && { href: '/staff/tasks', label: 'My tasks', icon: 'task' },
    { href: '/staff/chats', label: 'Chats', icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/approvals', label: role === 'admin' ? 'Approvals' : 'My requests', icon: 'check' },
    role === 'admin' && { href: '/staff/accounts', label: 'Accounts', icon: 'key' },
    role === 'assistant' && { href: '/staff/pay', label: 'My earnings', icon: 'money' },
    (role === 'admin' || role === 'manager') && { href: '/staff/pay', label: 'Assistant pay', icon: 'money' },
    (role === 'admin' || role === 'manager') && { href: '/staff/review', label: 'Chat review', icon: 'chat' },
    (role === 'admin' || role === 'manager') && { href: '/staff/team', label: 'Team', icon: 'team' },
    (role === 'admin' || role === 'manager') && { href: '/sales', label: 'Sales', icon: 'megaphone' },
    (role === 'admin' || role === 'manager') && { href: '/sales/inquiries', label: 'Visitor questions', icon: 'help' },
    role === 'admin' && { href: '/staff/support', label: 'Support numbers', icon: 'help' },
    role === 'admin' && { href: '/staff/test', label: 'Test mode', icon: 'eye' },
    { href: '/support', label: 'Support page', icon: 'help' },
  ].filter(Boolean);
}

export const salesNav = () => [
  { href: '/sales', label: 'Sales', icon: 'megaphone' },
  { href: '/sales/inquiries', label: 'Visitor questions', icon: 'help' },
];
