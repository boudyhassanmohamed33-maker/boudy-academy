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
  assistant: { role: 'assistant', name: 'Test Assistant' },
  manager: { role: 'manager', name: 'Test Admin Team' },
  sales: { role: 'sales', name: 'Test Sales' },
};
const RET = 'ba-test-ret';
const HOURS = 4;
const kindOf = (fd) => (Object.hasOwn(TEST_KINDS, String(fd.get('kind'))) ? String(fd.get('kind')) : null);
const sign = (v) => crypto.createHmac('sha256', String(process.env.SUPABASE_SERVICE_ROLE_KEY || '')).update('test-return:' + v).digest('hex');

async function findTest(ad, adminId, kind) {
  const { data } = await ad.from('profiles').select('id, email, role, full_name').eq('is_test', true).eq('test_owner', adminId).eq('role', TEST_KINDS[kind].role).limit(1);
  return data?.[0] || null;
}

// Signs this browser in as the account with this email (one-time link made on the server, never sent anywhere)
async function signInAs(email) {
  const ad = supabaseAdmin();
  const { data, error } = await ad.auth.admin.generateLink({ type: 'magiclink', email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) return false;
  const sb = await supabaseServer();
  let r = await sb.auth.verifyOtp({ token_hash: hash, type: 'email' });
  if (r.error) r = await sb.auth.verifyOtp({ token_hash: hash, type: 'magiclink' });
  return !r.error;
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
    // the test assistant can do every assistant job, on every course, so the admin sees all of it
    const { data: subs } = await ad.from('subjects').select('id');
    if (subs?.length) await ad.from('staff_subjects').insert(subs.map((s) => ({ staff_id: id, subject_id: s.id })));
    await ad.from('staff_permissions').upsert({ staff_id: id, can_upload_pdf: true, can_grade: true, can_upload_video: true });
  }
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
    if (error) await ad.from('profiles').update({ blocked: true }).eq('id', t.id).eq('is_test', true);
  }
  revalidatePath('/staff/test');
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
  const fail = async () => {
    store.delete(RET);
    const sb = await supabaseServer();
    await sb.auth.signOut();
    redirect('/login');
  };
  if (!/^[a-f0-9]{64}$/.test(nonce || '') || !mac || !crypto.timingSafeEqual(Buffer.from(sign(nonce)), Buffer.from(mac.padEnd(64, '0').slice(0, 64)))) return fail();
  const { user, profile } = await getMe();
  if (!user || !profile?.is_test) return fail();
  const ad = supabaseAdmin();
  const { data: row } = await ad.from('test_switches').select('admin_id, test_id, expires_at, used_at').eq('nonce', nonce).maybeSingle();
  if (!row || row.used_at || new Date(row.expires_at) < new Date() || row.test_id !== user.id) return fail();
  await ad.from('test_switches').update({ used_at: new Date().toISOString() }).eq('nonce', nonce);
  const { data: adm } = await ad.from('profiles').select('email, role, blocked').eq('id', row.admin_id).maybeSingle();
  if (!adm || adm.role !== 'admin' || adm.blocked) return fail();
  store.delete(RET);
  const ok = await signInAs(adm.email);
  if (!ok) return fail();
  redirect('/staff/test');
}
