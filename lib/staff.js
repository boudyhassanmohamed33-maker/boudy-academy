import 'server-only';

// Subjects this staff member works on. null = every subject (the admin).
export async function mySubjectIds(sb, user, profile) {
  if (profile?.role === 'admin' || profile?.role === 'manager') return null;
  const [{ data: a }, { data: b }] = await Promise.all([
    sb.from('subjects').select('id').eq('teacher_id', user.id),
    sb.from('staff_subjects').select('subject_id').eq('staff_id', user.id),
  ]);
  return [...new Set([...(a || []).map((x) => x.id), ...(b || []).map((x) => x.subject_id)])];
}

const NONE = '00000000-0000-0000-0000-000000000000';

// limit a subjects query to the subjects this teacher may manage
export async function scopeSubjects(query, sb, user, profile, col = 'id') {
  const ids = await mySubjectIds(sb, user, profile);
  if (ids === null) return query;
  return query.in(col, ids.length ? ids : [NONE]);
}

// may this signed-in teacher manage this subject? (checked again in the database)
export async function canManage(sb, subjectId) {
  if (!subjectId) return false;
  const { data } = await sb.rpc('owns_subject', { sid: subjectId });
  return data === true;
}

// The admin's own teaching: courses he explains himself. A course he created counts unless a teacher is linked to it
// (then that teacher explains it); a course he is linked to himself always counts.
export async function myTeachingIds(sb, user) {
  const [{ data: own }, { data: links }] = await Promise.all([
    sb.from('subjects').select('id').eq('teacher_id', user.id),
    sb.from('staff_subjects').select('subject_id, staff_id, profiles(role)'),
  ]);
  const taughtByOther = new Set((links || []).filter((l) => l.staff_id !== user.id && l.profiles?.role === 'teacher').map((l) => l.subject_id));
  const mineLinked = (links || []).filter((l) => l.staff_id === user.id).map((l) => l.subject_id);
  return [...new Set([...(own || []).map((s) => s.id).filter((id) => !taughtByOther.has(id)), ...mineLinked])];
}

// may this person open and lock courses for students? The admin and the admin team (through requests): yes;
// a teacher: only when the admin lets him take the money from his students himself.
export async function teacherCollects(sb, profile) {
  if (profile?.role !== 'teacher') return true;
  const { data } = await sb.from('teacher_terms').select('collects_self').eq('staff_id', profile.id).maybeSingle();
  return data?.collects_self === true;
}
