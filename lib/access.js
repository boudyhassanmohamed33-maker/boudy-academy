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
  // a teacher sees everything only in the subjects they work on; the admin sees every subject
  const staff = !!prof && !prof.blocked && ['teacher', 'admin'].includes(prof.role) && (await staffHasSubject(studentId, subjectId));
  const subjOv = ovs?.find((o) => !o.lesson_id)?.state || null;
  const lessonOv = Object.fromEntries((ovs || []).filter((o) => o.lesson_id).map((o) => [o.lesson_id, o.state]));
  const sub = subs?.[0] || null;
  // level 1: may the student enter the subject at all?
  const subjectOpen = !!staff || (!!prof && !prof.blocked && subjOv !== 'locked' && (subjOv === 'open' || subjOv === 'all' || !!sub));
  // level 2: inside an opened subject, every lecture is open only with "all lectures" or a subscription
  const allLessons = !!staff || (subjectOpen && (subjOv === 'all' || !!sub));
  const lessonOpen = (lesson) => {
    if (staff) return true;
    if (!subjectOpen) return false;
    if (lessonOv[lesson.id] === 'locked') return false;
    if (allLessons) return true;
    if (lessonOv[lesson.id] === 'open') return true;
    return !!lesson.free_preview; // only lessons the teacher marked "free for everyone"
  };
  return { staff, sub, subjectOpen, allLessons, subjOv, lessonOpen };
}

export async function canViewLesson(studentId, lessonId) {
  const { data } = await supabaseAdmin().rpc('can_view_lesson', { p_student: studentId, p_lesson: lessonId });
  return data === true;
}
export async function hasSubjectAccess(studentId, subjectId) {
  const ad = supabaseAdmin();
  const { data: prof } = await ad.from('profiles').select('role, blocked').eq('id', studentId).single();
  if (!prof || prof.blocked) return false;
  if (['teacher', 'admin'].includes(prof.role)) return staffHasSubject(studentId, subjectId);
  if (prof.role !== 'student') return false;
  const { data } = await ad.rpc('has_subject_access', { p_student: studentId, p_subject: subjectId });
  return data === true;
}

export async function staffHasSubject(staffId, subjectId) {
  const { data } = await supabaseAdmin().rpc('staff_has_subject', { p_staff: staffId, p_subject: subjectId });
  return data === true;
}

// reviews are opened one by one (or marked free); the database decides
export async function canViewReview(userId, reviewId) {
  const { data } = await supabaseAdmin().rpc('can_view_review', { p_student: userId, p_review: reviewId });
  return data === true;
}
// an extra video or file of a lecture, review or book
export async function canViewItem(userId, itemId) {
  const { data } = await supabaseAdmin().rpc('can_view_item', { p_student: userId, p_item: itemId });
  return data === true;
}
