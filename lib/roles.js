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
export const homeFor = (p) => (isSales(p) ? '/sales' : isStaff(p) ? '/staff' : p?.role === 'student' && p.approval && p.approval !== 'approved' ? '/waiting' : p?.role === 'student' && p.late_hold ? '/on-hold' : '/dashboard');

// the jobs the admin hands out by email
// A teacher is one role: the admin ticks any courses from any track and year (3rd prep, 1st-3rd secondary,
// university courses), and all of them show on the teacher's own pages.
export const STAFF_KINDS = [
  { v: 'teacher', label: 'Teacher (prep, secondary and / or university courses)', ar: 'مدرس (إعدادي و/أو ثانوي و/أو جامعة)', role: 'teacher', science: true },
  { v: 'assistant', label: 'Science assistant (answers chats, sees student codes only)', ar: 'مساعد علمي (يرد على المحادثات ويرى كود الطالب فقط)', role: 'assistant', science: true },
  { v: 'manager', label: 'Admin assistant (sees the management parts you switch on; changes need your approval)', ar: 'مساعد إداري (يرى أقسام الإدارة التي تفتحها له، وتغييراته تنتظر موافقتك)', role: 'manager' },
  { v: 'sales', label: 'Sales team (older accounts only)', ar: 'فريق المبيعات (للحسابات القديمة فقط)', role: 'sales', hidden: true },
];
// the track a teacher is filed under: the one track of all their courses, or none when they teach in several
export function trackOfCourses(kinds) {
  const set = new Set((kinds || []).map((k) => (k === 'school' ? 'school' : k === 'prep' ? 'prep' : 'uni')));
  return set.size === 1 ? [...set][0] : null;
}
export const kindLabel = (k, lang) => (lang === 'ar' ? k.ar : k.label);
export const TEAM_ROLES = ['teacher', 'assistant', 'manager', 'sales'];

export function roleLabel(p, lang = 'en') {
  if (!p) return '';
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  if (p.role === 'admin') return t('Administrator', 'المدير');
  if (p.role === 'manager') return t('Admin assistant', 'مساعد إداري');
  if (p.role === 'sales') return t('Sales team', 'فريق المبيعات');
  if (p.role === 'assistant') return t('Science assistant', 'مساعد علمي');
  if (p.role === 'teacher') {
    if (p.staff_track === 'school') return t('Thanaweya Amma teacher', 'مدرس الثانوية العامة');
    if (p.staff_track === 'prep') return t('3rd prep teacher', 'مدرس الصف الثالث الإعدادي');
    if (p.staff_track === 'uni') return t('University teacher', 'مدرس جامعي');
    return t('Teacher', 'مدرس');
  }
  return t('Student', 'طالب');
}

// how a teacher's name is shown: "Eng." for university teachers, "Mr." for school and prep teachers
export function teacherTitle(p, lang = 'en', ctx) {
  if (!p || p.role !== 'teacher') return '';
  // ctx: the track of the course the name is shown on (a teacher can teach in several tracks)
  const k = ctx || p.staff_track;
  if (!k) return '';
  if (k === 'uni') return lang === 'ar' ? 'م.' : 'Eng.';
  return lang === 'ar' ? 'أ.' : 'Mr.';
}
export function staffName(p, lang = 'en', ctx) {
  const name = String(p?.full_name || '').trim();
  if (!name) return '';
  const tt = teacherTitle(p, lang, ctx);
  // don't double it when the name already starts with a title
  if (!tt || /^(eng|mr|mrs|ms|dr|م|أ|د)\.?\s/i.test(name)) return name;
  return `${tt} ${name}`;
}
