// Who is who. The database checks every one of these again (row level security).
export const STAFF_ROLES = ['teacher', 'assistant', 'admin'];
export const TEACHER_ROLES = ['teacher', 'admin'];

export const isStaff = (p) => !!p && !p.blocked && STAFF_ROLES.includes(p.role);
export const isTeacher = (p) => !!p && !p.blocked && TEACHER_ROLES.includes(p.role);
export const isAdmin = (p) => !!p && !p.blocked && p.role === 'admin';

// the three jobs the admin hands out by email
export const STAFF_KINDS = [
  { v: 'school', label: 'Thanaweya Amma teacher', role: 'teacher', track: 'school' },
  { v: 'uni', label: 'University teacher', role: 'teacher', track: 'uni' },
  { v: 'assistant', label: 'Assistant (answers chats)', role: 'assistant', track: null },
];

export function roleLabel(p) {
  if (!p) return '';
  if (p.role === 'admin') return 'Administrator';
  if (p.role === 'assistant') return 'Assistant';
  if (p.role === 'teacher') return p.staff_track === 'school' ? 'Thanaweya Amma teacher' : p.staff_track === 'uni' ? 'University teacher' : 'Teacher';
  return 'Student';
}
