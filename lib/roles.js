// Who is who. The database checks every one of these again (row level security).
export const STAFF_ROLES = ['teacher', 'assistant', 'admin'];
export const TEACHER_ROLES = ['teacher', 'admin'];

export const isStaff = (p) => !!p && !p.blocked && STAFF_ROLES.includes(p.role);
export const isTeacher = (p) => !!p && !p.blocked && TEACHER_ROLES.includes(p.role);
export const isAdmin = (p) => !!p && !p.blocked && p.role === 'admin';

// the three jobs the admin hands out by email
export const STAFF_KINDS = [
  { v: 'school', label: 'مدرس ثانوية عامة', role: 'teacher', track: 'school' },
  { v: 'uni', label: 'مدرس جامعة', role: 'teacher', track: 'uni' },
  { v: 'assistant', label: 'أسستنت (يرد على الشات)', role: 'assistant', track: null },
];

export function roleLabel(p) {
  if (!p) return '';
  if (p.role === 'admin') return 'المدير';
  if (p.role === 'assistant') return 'أسستنت';
  if (p.role === 'teacher') return p.staff_track === 'school' ? 'مدرس ثانوية عامة' : p.staff_track === 'uni' ? 'مدرس جامعة' : 'مدرس';
  return 'طالب';
}
