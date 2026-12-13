'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { pushTo } from '@/lib/push';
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
      const ids = (Array.isArray(who) ? who : []).map((x) => (typeof x === 'string' ? x : x?.access_request_staff || x?.id)).filter(Boolean);
      const item = [q.subjects?.name, q.lessons?.title || q.reviews?.title].filter(Boolean).join(' · ');
      await pushTo(ids, { title: 'طلب فتح · Access request', body: `${profile.student_code || ''} ${profile.full_name || ''} · ${item}`.trim(), url: `/staff/requests/${id}`, tag: 'access' });
    } catch (e) { console.error('[access] notify failed', e?.message); }
  });
  revalidatePath(`/subjects/${s}`);
  return { ok: true, id };
}

// The team handles a request: contacted / back to new / note (admin, admin team, the course's teacher);
// approve / decline (the admin or the course's teacher). Approving opens what was asked for.
export async function setRequest(prev, fd) {
  const { sb, user } = await getMe();
  if (!user) return { error: 'not allowed' };
  const id = ok(fd.get('id'));
  const status = String(fd.get('status') || '');
  if (!id || !['new', 'contacted', 'approved', 'declined'].includes(status)) return { error: 'bad request' };
  const note = fd.has('note') ? String(fd.get('note') || '').slice(0, 1000) : null;
  const { error } = await sb.rpc('set_access_request', { p_id: id, p_status: status, p_note: note });
  if (error) return { error: /not allowed/.test(error.message) ? 'not allowed' : 'could not save' };
  if (status === 'approved') {
    after(async () => {
      try {
        const { data: q } = await supabaseAdmin().from('access_requests').select('student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
        if (q) await pushTo([q.student_id], { title: 'BoUdy Academy', body: `تم فتح ${q.subjects?.name || 'الكورس'} · Opened for you`, url: `/subjects/${q.subject_id}`, tag: 'access' });
      } catch (e) { console.error('[access] notify failed', e?.message); }
    });
  }
  revalidatePath('/staff/requests');
  revalidatePath(`/staff/requests/${id}`);
  return { ok: true, status, at: Date.now() };
}
