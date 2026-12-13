// Who is who. The database checks every one of these again (row level security).
// manager = admin team (sees everything; each change waits for the admin's approval)
// sales = sales team (their own area only)
export const STAFF_ROLES = ['teacher', 'assistant', 'admin', 'manager'];
export const TEACHER_ROLES = ['teacher', 'admin'];

export const isStaff = (p) => !!p && !p.blocked && STAFF_ROLES.includes(p.role);
export const isTeacher = (p) => !!p && !p.blocked && TEACHER_ROLES.includes(p.role);
export const isAdmin = (p) => !!p && !p.blocked && p.role === 'admin';
export const isManager = (p) => !!p && !p.blocked && p.role === 'manager';
export const isSales = (p) => !!p && !p.blocked && p.role === 'sales';
// may look at courses, students and exams (teachers: their own courses; admin and admin team: all)
export const isViewer = (p) => isTeacher(p) || isManager(p);

// where each account lands after signing in
export const homeFor = (p) => (isSales(p) ? '/sales' : isStaff(p) ? '/staff' : '/dashboard');

// the jobs the admin hands out by email
export const STAFF_KINDS = [
  { v: 'school', label: 'Thanaweya Amma teacher', ar: 'مدرس الثانوية العامة', role: 'teacher', track: 'school', science: true },
  { v: 'uni', label: 'University teacher', ar: 'مدرس جامعي', role: 'teacher', track: 'uni', science: true },
  { v: 'assistant', label: 'Assistant (answers chats)', ar: 'مساعد علمي (يرد على المحادثات)', role: 'assistant', track: null, science: true },
  { v: 'manager', label: 'Admin team (sees everything, changes need your approval)', ar: 'فريق الإدارة (يرى كل شيء، وتغييراته تنتظر موافقتك)', role: 'manager', track: null },
  { v: 'sales', label: 'Sales team', ar: 'فريق المبيعات', role: 'sales', track: null },
];
export const kindLabel = (k, lang) => (lang === 'ar' ? k.ar : k.label);
export const TEAM_ROLES = ['teacher', 'assistant', 'manager', 'sales'];

export function roleLabel(p, lang = 'en') {
  if (!p) return '';
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  if (p.role === 'admin') return t('Administrator', 'المدير');
  if (p.role === 'manager') return t('Admin team', 'فريق الإدارة');
  if (p.role === 'sales') return t('Sales team', 'فريق المبيعات');
  if (p.role === 'assistant') return t('Assistant', 'مساعد علمي');
  if (p.role === 'teacher') return p.staff_track === 'school' ? t('Thanaweya Amma teacher', 'مدرس الثانوية العامة') : p.staff_track === 'uni' ? t('University teacher', 'مدرس جامعي') : t('Teacher', 'مدرس');
  return t('Student', 'طالب');
}
