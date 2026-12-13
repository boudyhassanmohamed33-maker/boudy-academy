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
