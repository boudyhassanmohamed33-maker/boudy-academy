'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { pushTo, keepRecipients } from '@/lib/push';
import { firstInstaPay, instaIsLink } from '@/lib/support';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = (v) => (v && UUID.test(String(v)) ? String(v) : null);

// A student asks to open a course, a lecture or a review. The request reaches the admin, the admin team
// and the course's teacher (in the site and as a phone notification). Asking again returns the same request.
export async function requestAccess(subjectId, lessonId = null, reviewId = null) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.role !== 'student' || profile.blocked) return { error: 'not allowed' };
  const s = ok(subjectId), l = ok(lessonId), r = ok(reviewId);
  if (!s || (lessonId && !l) || (reviewId && !r) || (l && r)) return { error: 'bad request' };
  const { data: id, error } = await sb.rpc('request_access', { p_subject: s, p_lesson: l, p_review: r });
  if (error || !id) return { error: /too many/.test(error?.message || '') ? 'too many' : 'not allowed' };
  after(async () => {
    try {
      const adm = supabaseAdmin();
      const [{ data: who }, { data: q }] = await Promise.all([
        adm.rpc('access_request_staff', { p_id: id }),
        adm.from('access_requests').select('created_at, subjects(name), lessons(title), reviews(title)').eq('id', id).maybeSingle(),
      ]);
      // only a new request rings (asking twice does not ring twice)
      if (!q || Date.now() - new Date(q.created_at).getTime() > 60000) return;
      const ids = await keepRecipients((Array.isArray(who) ? who : []).map((x) => (typeof x === 'string' ? x : x?.access_request_staff || x?.id)).filter(Boolean), user.id, { teacherMustCollect: true });
      const item = [q.subjects?.name, q.lessons?.title || q.reviews?.title].filter(Boolean).join(' · ');
      await pushTo(ids, { title: 'طلب فتح · Access request', body: `${profile.student_code || ''} ${profile.full_name || ''} · ${item}`.trim(), url: `/staff/requests/${id}`, tag: 'access' });
    } catch (e) { console.error('[access] notify failed', e?.message); }
  });
  revalidatePath(`/subjects/${s}`);
  return { ok: true, id };
}

// The team handles a request: contacted / back to new / note (admin, admin team, the course's teacher);
// approve / decline (the admin or the course's teacher). Approving opens what was asked for.
// one status change through the database (which checks who may do it); approving opens what was asked for
async function applyRequest(sb, id, status, note) {
  const { error } = await sb.rpc('set_access_request', { p_id: id, p_status: status, p_note: note });
  if (error) return /not allowed/.test(error.message) ? 'not allowed' : 'could not save';
  if (status === 'approved') {
    after(async () => {
      try {
        const { data: q } = await supabaseAdmin().from('access_requests').select('student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
        if (q) await pushTo([q.student_id], { title: 'BoUdy Academy', body: `تم فتح ${q.subjects?.name || 'الكورس'} · Opened for you`, url: `/subjects/${q.subject_id}`, tag: 'access' });
      } catch (e) { console.error('[access] notify failed', e?.message); }
    });
  }
  return null;
}

export async function setRequest(prev, fd) {
  const { sb, user } = await getMe();
  if (!user) return { error: 'not allowed' };
  const id = ok(fd.get('id'));
  const status = String(fd.get('status') || '');
  if (!id || !['new', 'contacted', 'approved', 'declined'].includes(status)) return { error: 'bad request' };
  const note = fd.has('note') ? String(fd.get('note') || '').slice(0, 1000) : null;
  const err = await applyRequest(sb, id, status, note);
  if (err) return { error: err };
  revalidatePath('/staff/requests');
  revalidatePath(`/staff/requests/${id}`);
  return { ok: true, status, at: Date.now() };
}

// Round 31: one tap on a request card (contacted / open the course / decline with an optional reason).
// The decline reason, when written, is kept as the request's note for the team.
export async function quickRequest(fd) {
  const { sb, user } = await getMe();
  if (!user) return;
  const id = ok(fd.get('id'));
  const status = String(fd.get('status') || '');
  if (!id || !['new', 'contacted', 'approved', 'declined'].includes(status)) return;
  const reason = String(fd.get('reason') || '').trim().slice(0, 300);
  await applyRequest(sb, id, status, status === 'declined' && reason ? `سبب الرفض: ${reason}` : null);
  revalidatePath('/staff/requests');
  revalidatePath(`/staff/requests/${id}`);
}

// Round 32: «تم الاستلام». The admin (or the admin team, when "Access requests" is on for them) confirms the money
// for a request arrived. The database opens what was asked for, writes the amount in the sales log and in the
// student's course account (paid so far / still owed), and the student is told.
export async function confirmPayment(fd) {
  const { sb, user } = await getMe();
  if (!user) return;
  const id = ok(fd.get('id'));
  const amount = Math.round(Number(String(fd.get('amount') || '').replace(/[^\d.]/g, '')) * 100) / 100;
  if (!id || !(amount > 0)) return;
  const { error } = await sb.rpc('confirm_payment', { p_request: id, p_amount: amount });
  if (!error) {
    after(async () => {
      try {
        const { data: q } = await supabaseAdmin().from('access_requests').select('student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
        if (q) await pushTo([q.student_id], { title: 'BoUdy Academy', body: `تم استلام ${amount} ج.م · ${q.subjects?.name || ''} · Payment received`.slice(0, 160), url: '/account#payments', tag: `paid-${id}` });
      } catch { /* a notification never stops the payment */ }
    });
  }
  revalidatePath('/staff/requests');
  revalidatePath(`/staff/requests/${id}`);
  revalidatePath('/staff/finance');
}

// Round 31: open several requests at once (each one goes through the same check and opening as one tap)
export async function bulkApprove(fd) {
  const { sb, user } = await getMe();
  if (!user) return;
  const ids = [...new Set(fd.getAll('pick').map(ok).filter(Boolean))].slice(0, 50);
  for (const id of ids) await applyRequest(sb, id, 'approved', null);
  revalidatePath('/staff/requests');
}

// Round 29: "Request to open this course" on a locked course. Sends the request (as above) and opens a support
// chat with the academy about that course, then takes the student to that chat. Asking again opens the same chat.
export async function requestCourseChat(fd) {
  const { sb, user, profile } = await getMe();
  if (!user || !profile) redirect('/login');
  const s = ok(fd.get('subject_id'));
  if (!s) redirect('/subjects');
  if (profile.role !== 'student' || profile.blocked) redirect(`/subjects/${s}`);
  const { data, error } = await sb.rpc('open_course_request', { p_subject: s });
  const chat = ok(data?.chat);
  // round 32: with the academy's InstaPay link set in «أرقام الدعم», the student goes straight to it to pay
  // (the request still reaches the academy, which opens the course after it sees the money arrive)
  const insta = fd.get('pay') === '1' ? await firstInstaPay(sb).catch(() => null) : null;
  if (error || !chat) redirect(`/subjects/${s}?req=${/too many/.test(error?.message || '') ? 'many' : 'error'}`);
  const rid = ok(data?.request);
  if (data?.fresh && rid) {
    after(async () => {
      try {
        const adm = supabaseAdmin();
        const [{ data: who }, { data: q }] = await Promise.all([
          adm.rpc('access_request_staff', { p_id: rid }),
          adm.from('access_requests').select('subjects(name)').eq('id', rid).maybeSingle(),
        ]);
        const ids = await keepRecipients((Array.isArray(who) ? who : []).map((x) => (typeof x === 'string' ? x : x?.access_request_staff || x?.id)).filter(Boolean), user.id, { teacherMustCollect: true });
        await pushTo(ids, { title: 'طلب فتح · Access request', body: `${profile.student_code || ''} ${profile.full_name || ''} · ${q?.subjects?.name || ''}`.trim(), url: `/staff/requests/${rid}`, tag: 'access' });
      } catch (e) { console.error('[access] notify failed', e?.message); }
    });
  }
  revalidatePath(`/subjects/${s}`);
  revalidatePath('/ask');
  if (insta && instaIsLink(insta.target)) redirect(insta.target);
  redirect(`/ask/${chat}`);
}
