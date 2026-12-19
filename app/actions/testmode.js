'use server';
import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireAdmin, getMe } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';

// Test mode (admin only): one real test account per role, marked is_test.
// Test accounts never count in stats, pay, alerts or lists, and their passwords are random and never shown.
const TEST_KINDS = {
  student: { role: 'student', name: 'Test Student' },
  teacher: { role: 'teacher', name: 'Test Teacher' },
  assistant: { role: 'assistant', name: 'Test Assistant' },
  manager: { role: 'manager', name: 'Test Admin Team' },
  sales: { role: 'sales', name: 'Test Sales' },
};
const RET = 'ba-test-ret';
const HOURS = 12;   // a test session can last a whole working day
const kindOf = (fd) => (Object.hasOwn(TEST_KINDS, String(fd.get('kind'))) ? String(fd.get('kind')) : null);
const sign = (v) => crypto.createHmac('sha256', String(process.env.SUPABASE_SERVICE_ROLE_KEY || '')).update('test-return:' + v).digest('hex');

// The admin's own test account of this kind; else any test account of this kind (one made by another admin
// login, or before test_owner was kept), so it can still be used and deleted from here.
async function findTest(ad, adminId, kind) {
  const { data } = await ad.from('profiles').select('id, email, role, full_name, test_owner').eq('is_test', true).eq('role', TEST_KINDS[kind].role).is('removed_at', null).order('created_at').limit(30);
  let list = data || [];
  // round 32: a teacher's own «منظور الطالب» account is theirs, never the admin's test student
  const owners = [...new Set(list.map((p) => p.test_owner).filter(Boolean))];
  if (owners.length) {
    const { data: who } = await ad.from('profiles').select('id, role').in('id', owners);
    const teacherOwned = new Set((who || []).filter((x) => x.role === 'teacher').map((x) => x.id));
    list = list.filter((p) => !teacherOwned.has(p.test_owner));
  }
  return list.find((p) => p.test_owner === adminId) || list[0] || null;
}

// Signs this browser in as the account with this email (one-time link made on the server, never sent anywhere)
async function signInAs(email) {
  const ad = supabaseAdmin();
  // two tries: a one-time link can fail once when the sign-in service is slow
  for (let i = 0; i < 2; i++) {
    const { data, error } = await ad.auth.admin.generateLink({ type: 'magiclink', email });
    const hash = data?.properties?.hashed_token;
    if (error || !hash) continue;
    const sb = await supabaseServer();
    let r = await sb.auth.verifyOtp({ token_hash: hash, type: 'email' });
    if (r.error) r = await sb.auth.verifyOtp({ token_hash: hash, type: 'magiclink' });
    if (!r.error) return true;
  }
  return false;
}

// The track (Thanaweya Amma or one university) and, for a teacher or an assistant, the courses.
// A teacher may only have courses of the chosen track; an assistant may have any. No course ticked = every course of the track.
async function applyScope(ad, id, kind, fd) {
  if (!['student', 'teacher', 'assistant'].includes(kind)) return;
  const uniId = String(fd.get('university_id') || '');
  const { data: uni } = uniId ? await ad.from('universities').select('id, kind').eq('id', uniId).maybeSingle() : { data: null };
  if (kind === 'student') {
    if (uni) await ad.from('profiles').update({ university_id: uni.id }).eq('id', id).eq('is_test', true);
    return;
  }
  const { data: subs } = await ad.from('subjects').select('id, university_id');
  const inTrack = (subs || []).filter((s) => !uni || s.university_id === uni.id).map((s) => s.id);
  const ticked = fd.getAll('subjects').map(String).filter((x) => inTrack.includes(x));
  const chosen = ticked.length ? ticked : inTrack;
  if (kind === 'teacher') {
    await ad.from('profiles').update({ staff_track: uni?.kind === 'school' ? 'school' : uni?.kind === 'prep' ? 'prep' : 'uni', university_id: uni?.id || null }).eq('id', id).eq('is_test', true);
  }
  await ad.from('staff_subjects').delete().eq('staff_id', id);
  if (chosen.length) await ad.from('staff_subjects').insert(chosen.map((s) => ({ staff_id: id, subject_id: s })));
}

// Changes the track and courses of an existing test account
export async function setTestScope(fd) {
  const { user } = await requireAdmin();
  const kind = kindOf(fd);
  if (!kind) return;
  const ad = supabaseAdmin();
  const t = await findTest(ad, user.id, kind);
  if (t) await applyScope(ad, t.id, kind, fd);
  revalidatePath('/staff/test');
}

export async function createTestAccount(fd) {
  const { user } = await requireAdmin();
  const kind = kindOf(fd);
  if (!kind) return;
  const ad = supabaseAdmin();
  if (await findTest(ad, user.id, kind)) { revalidatePath('/staff/test'); return; }
  const email = `boudy-test-${kind}-${crypto.randomBytes(4).toString('hex')}@example.com`;
  const password = crypto.randomBytes(24).toString('base64url'); // never shown or stored anywhere
  const { data, error } = await ad.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: TEST_KINDS[kind].name, lang: 'en' } });
  if (error || !data?.user) return;
  const id = data.user.id;
  await ad.from('profiles').update({ role: TEST_KINDS[kind].role, is_test: true, test_owner: user.id, full_name: TEST_KINDS[kind].name, max_devices: 10 }).eq('id', id);
  if (kind === 'assistant') {
    // the test assistant can do every assistant job, so the admin sees all of it
    await ad.from('staff_permissions').upsert({ staff_id: id, can_upload_pdf: true, can_grade: true, can_upload_video: true });
  }
  await applyScope(ad, id, kind, fd);
  revalidatePath('/staff/test');
}

export async function deleteTestAccount(fd) {
  const { user } = await requireAdmin();
  const kind = kindOf(fd);
  if (!kind) return;
  const ad = supabaseAdmin();
  const t = await findTest(ad, user.id, kind);
  if (t) {
    const { error } = await ad.auth.admin.deleteUser(t.id);
    // the sign-in account can't always be deleted (its work is linked to it): then it is removed, so it leaves
    // the team list and every list, and can't sign in
    if (error) await ad.from('profiles').update({ blocked: true, removed_at: new Date().toISOString() }).eq('id', t.id).eq('is_test', true);
    await ad.from('staff_subjects').delete().eq('staff_id', t.id);
  }
  revalidatePath('/staff/test');
  revalidatePath('/staff/team');
  revalidatePath('/staff/work');
}

// Shows the student welcome (with the code and confetti) to the test student again
export async function resetTestWelcome() {
  const { user } = await requireAdmin();
  const ad = supabaseAdmin();
  const t = await findTest(ad, user.id, 'student');
  if (t) await ad.from('profiles').update({ code_seen: false }).eq('id', t.id).eq('is_test', true);
  revalidatePath('/staff/test');
}

export async function switchToTest(fd) {
  const { user } = await requireAdmin();
  const kind = kindOf(fd);
  if (!kind) return;
  const ad = supabaseAdmin();
  const t = await findTest(ad, user.id, kind);
  if (!t) redirect('/staff/test');
  const nonce = crypto.randomBytes(32).toString('hex');
  const { error } = await ad.from('test_switches').insert({ nonce, admin_id: user.id, test_id: t.id, expires_at: new Date(Date.now() + HOURS * 3600e3).toISOString() });
  if (error) redirect('/staff/test?e=1');
  (await cookies()).set(RET, `${nonce}.${sign(nonce)}`, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: HOURS * 3600 });
  const ok = await signInAs(t.email);
  if (!ok) { (await cookies()).delete(RET); redirect('/staff/test?e=1'); }
  redirect(kind === 'student' ? '/dashboard' : kind === 'sales' ? '/sales' : '/staff');
}

export async function backToAdmin() {
  const store = await cookies();
  const raw = store.get(RET)?.value || '';
  const [nonce, mac] = raw.split('.');
  // the way back is gone (older than 12 hours, or opened in another browser): sign the test account out and
  // say so on the sign-in page, so the admin signs in with his own account
  const fail = async () => {
    store.delete(RET);
    const sb = await supabaseServer();
    await sb.auth.signOut();
    redirect('/login?test=ended');
  };
  if (!/^[a-f0-9]{64}$/.test(nonce || '') || !mac || !crypto.timingSafeEqual(Buffer.from(sign(nonce)), Buffer.from(mac.padEnd(64, '0').slice(0, 64)))) return fail();
  const { user, profile } = await getMe();
  if (!user || !profile?.is_test) return fail();
  const ad = supabaseAdmin();
  const { data: row } = await ad.from('test_switches').select('admin_id, test_id, expires_at, used_at').eq('nonce', nonce).maybeSingle();
  if (!row || row.used_at || new Date(row.expires_at) < new Date() || row.test_id !== user.id) return fail();
  await ad.from('test_switches').update({ used_at: new Date().toISOString() }).eq('nonce', nonce);
  const { data: adm } = await ad.from('profiles').select('email, role, blocked').eq('id', row.admin_id).maybeSingle();
  if (!adm || !['admin', 'teacher'].includes(adm.role) || adm.blocked) return fail();
  store.delete(RET);
  const ok = await signInAs(adm.email);
  if (!ok) return fail();
  redirect(adm.role === 'teacher' ? '/staff/preview' : '/staff/test');
}

// Round 32: «منظور الطالب» for a teacher. The teacher gets one test student account of their own (is_test, so it
// never counts in lists, rankings, streak boards, pay or sales) that sees ONLY the teacher's own courses, fully
// open, exactly as a student would. The teacher switches into it and comes back with the bar at the top.
export async function teacherPreview() {
  const { user, profile } = await getMe();
  if (!user || profile?.role !== 'teacher' || profile.blocked || profile.is_test) redirect('/staff');
  const ad = supabaseAdmin();
  const [{ data: own }, { data: links }] = await Promise.all([
    ad.from('subjects').select('id, university_id').eq('teacher_id', user.id).limit(300),
    ad.from('staff_subjects').select('subject_id, subjects(university_id)').eq('staff_id', user.id).limit(300),
  ]);
  const subs = [...(own || []).map((s) => ({ id: s.id, uni: s.university_id })), ...(links || []).map((l) => ({ id: l.subject_id, uni: l.subjects?.university_id }))];
  const ids = [...new Set(subs.map((s) => s.id))];
  if (!ids.length) redirect('/staff/preview?e=none');
  const uni = profile.university_id || subs.find((s) => s.uni)?.uni || null;
  let { data: t } = await ad.from('profiles').select('id, email').eq('is_test', true).eq('role', 'student').eq('test_owner', user.id).is('removed_at', null).limit(1).maybeSingle();
  if (!t) {
    const email = `boudy-preview-${crypto.randomBytes(5).toString('hex')}@example.com`;
    const password = crypto.randomBytes(24).toString('base64url'); // never shown or stored anywhere
    const { data, error } = await ad.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: 'منظور الطالب', lang: profile.lang || 'ar' } });
    if (error || !data?.user) redirect('/staff/preview?e=1');
    t = { id: data.user.id, email };
    await ad.from('profiles').update({ role: 'student', is_test: true, test_owner: user.id, full_name: 'منظور الطالب', max_devices: 10, approval: 'approved', code_seen: true }).eq('id', t.id);
  }
  // only this teacher's courses, every lesson open (refreshed each time, so new courses come in)
  await ad.from('profiles').update({ university_id: uni }).eq('id', t.id).eq('is_test', true);
  await ad.from('access_overrides').delete().eq('student_id', t.id);
  await ad.from('access_overrides').insert(ids.map((sid) => ({ student_id: t.id, subject_id: sid, lesson_id: null, state: 'all' })));
  const nonce = crypto.randomBytes(32).toString('hex');
  const { error: e2 } = await ad.from('test_switches').insert({ nonce, admin_id: user.id, test_id: t.id, expires_at: new Date(Date.now() + HOURS * 3600e3).toISOString() });
  if (e2) redirect('/staff/preview?e=1');
  (await cookies()).set(RET, `${nonce}.${sign(nonce)}`, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: HOURS * 3600 });
  const ok = await signInAs(t.email);
  if (!ok) { (await cookies()).delete(RET); redirect('/staff/preview?e=1'); }
  redirect('/dashboard');
}
