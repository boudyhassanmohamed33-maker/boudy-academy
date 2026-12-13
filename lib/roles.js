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
  { v: 'school', label: 'Thanaweya Amma teacher', role: 'teacher', track: 'school', science: true },
  { v: 'uni', label: 'University teacher', role: 'teacher', track: 'uni', science: true },
  { v: 'assistant', label: 'Assistant (answers chats)', role: 'assistant', track: null, science: true },
  { v: 'manager', label: 'Admin team (sees everything, changes need your approval)', role: 'manager', track: null },
  { v: 'sales', label: 'Sales team', role: 'sales', track: null },
];
export const TEAM_ROLES = ['teacher', 'assistant', 'manager', 'sales'];

export function roleLabel(p) {
  if (!p) return '';
  if (p.role === 'admin') return 'Administrator';
  if (p.role === 'manager') return 'Admin team';
  if (p.role === 'sales') return 'Sales team';
  if (p.role === 'assistant') return 'Assistant';
  if (p.role === 'teacher') return p.staff_track === 'school' ? 'Thanaweya Amma teacher' : p.staff_track === 'uni' ? 'University teacher' : 'Teacher';
  return 'Student';
}
