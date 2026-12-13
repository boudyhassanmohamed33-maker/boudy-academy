// Science assistants see a student only by the student code: no name, photo, email or phone.
export const codeOnly = (viewer) => viewer?.role === 'assistant';

export function maskStudent(p, viewer, lang = 'en') {
  if (!p || !codeOnly(viewer)) return p;
  const label = lang === 'ar' ? 'طالب' : 'Student';
  return { id: p.id, full_name: `${label} ${p.student_code || '—'}`, student_code: p.student_code || null, avatar_path: null, email: null, phone: null };
}
