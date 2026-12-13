import 'server-only';
import { supabaseAdmin } from './supabase/admin';

// Everything the subject page needs to show what is open, for one student and one subject.
// (Only for display. Every video and file is checked again in the database before it is handed out.)
export async function accessState(studentId, subjectId) {
  const ad = supabaseAdmin();
  const [{ data: prof }, { data: ovs }, { data: subs }] = await Promise.all([
    ad.from('profiles').select('role, blocked').eq('id', studentId).single(),
    ad.from('access_overrides').select('lesson_id, state').eq('student_id', studentId).eq('subject_id', subjectId),
    ad.from('subscriptions').select('ends_at, plan').eq('student_id', studentId).eq('subject_id', subjectId)
      .lte('starts_at', new Date().toISOString()).gte('ends_at', new Date().toISOString()).order('ends_at', { ascending: false }).limit(1),
  ]);
  const staff = prof && ['teacher', 'admin'].includes(prof.role);
  const subjOv = ovs?.find((o) => !o.lesson_id)?.state || null;
  const lessonOv = Object.fromEntries((ovs || []).filter((o) => o.lesson_id).map((o) => [o.lesson_id, o.state]));
  const sub = subs?.[0] || null;
  const subjectOpen = !!staff || (!prof?.blocked && subjOv !== 'locked' && (subjOv === 'open' || !!sub));
  const lessonOpen = (lesson, firstPos) => {
    if (staff) return true;
    if (!prof || prof.blocked) return false;
    if (lessonOv[lesson.id] === 'locked') return false;
    if (lessonOv[lesson.id] === 'open') return true;
    if (subjectOpen) return true;
    if (subjOv === 'locked') return false;
    return !!lesson.free_preview; // only lessons the teacher marked «حصة مجانية للكل»
  };
  return { staff, sub, subjectOpen, subjOv, lessonOpen };
}

export async function canViewLesson(studentId, lessonId) {
  const { data } = await supabaseAdmin().rpc('can_view_lesson', { p_student: studentId, p_lesson: lessonId });
  return data === true;
}
export async function hasSubjectAccess(studentId, subjectId) {
  const ad = supabaseAdmin();
  const { data: prof } = await ad.from('profiles').select('role, blocked').eq('id', studentId).single();
  if (!prof || prof.blocked) return false;
  if (['teacher', 'admin'].includes(prof.role)) return true;
  const { data } = await ad.rpc('has_subject_access', { p_student: studentId, p_subject: subjectId });
  return data === true;
}
