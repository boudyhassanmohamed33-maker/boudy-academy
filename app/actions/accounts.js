'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BAN = '876000h'; // about 100 years: the login stays off until the admin restores it

function refresh() {
  revalidatePath('/staff/accounts');
  revalidatePath('/staff/students');
  revalidatePath('/staff/team');
}

// "Remove": hidden from every list, signed out, cannot sign in; all data kept. Admin only.
export async function removeAccount(_p, fd) {
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id) || id === user.id) return { error: 'This account cannot be removed.' };
  const { error } = await sb.rpc('admin_remove_account', { p_id: id });
  if (error) return { error: 'This account cannot be removed.' };
  const { error: e2 } = await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: BAN });
  refresh();
  return { ok: e2 ? 'Removed from the site. The login could not be switched off, so the account is also banned on the site.' : 'Removed. You can bring it back from the Removed list.' };
}

// "Restore": back exactly as it was (courses, chats, payments, ban state)
export async function restoreAccount(_p, fd) {
  const { sb } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id)) return { error: 'Not found.' };
  const { error: e1 } = await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: 'none' });
  if (e1) return { error: 'The login could not be switched back on. Please try again.' };
  const { error } = await sb.rpc('admin_restore_account', { p_id: id });
  if (error) return { error: 'Could not restore. Please try again.' };
  refresh();
  return { ok: 'Restored. The account can sign in again.' };
}

// "Delete permanently": only from the Removed list, after typing the email. Cannot be undone.
// A student loses everything (courses, chats, exams, payments, devices, files).
// A team member loses the login; their past chat replies stay, shown as "Former team member".
export async function deleteForever(_p, fd) {
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id) || id === user.id) return { error: 'This account cannot be deleted.' };
  const ad = supabaseAdmin();
  const { data: p } = await ad.from('profiles').select('id, email, role, removed_at, avatar_path').eq('id', id).maybeSingle();
  if (!p || p.role === 'admin') return { error: 'This account cannot be deleted.' };
  if (!p.removed_at) return { error: 'Remove the account first. It can be deleted for good only from the Removed list.' };
  if (str(fd, 'confirm', 200).toLowerCase() !== String(p.email || '').toLowerCase()) return { error: 'Type the account email exactly to confirm.' };

  // files kept in storage (the database rows go with the account)
  const files = { avatars: [], chats: [], receipts: [], questions: [], answers: [] };
  if (p.avatar_path) files.avatars.push(p.avatar_path);
  if (p.role === 'student') {
    const [{ data: chats }, { data: pays }, { data: qs }] = await Promise.all([
      ad.from('chats').select('id').eq('student_id', id),
      ad.from('payments').select('receipt_path').eq('student_id', id),
      ad.from('questions').select('id, image_path').eq('student_id', id),
    ]);
    const chatIds = (chats || []).map((c) => c.id);
    if (chatIds.length) {
      const { data: m } = await ad.from('chat_messages').select('file_path').in('chat_id', chatIds).not('file_path', 'is', null);
      files.chats.push(...(m || []).map((x) => x.file_path));
    }
    files.receipts.push(...(pays || []).map((x) => x.receipt_path).filter(Boolean));
    files.questions.push(...(qs || []).map((x) => x.image_path).filter(Boolean));
    const qIds = (qs || []).map((x) => x.id);
    if (qIds.length) {
      const { data: an } = await ad.from('answers').select('media_path').in('question_id', qIds).not('media_path', 'is', null);
      files.answers.push(...(an || []).map((x) => x.media_path));
    }
  } else {
    // courses taught by this person move to the admin, so nothing is lost
    await ad.from('subjects').update({ teacher_id: user.id }).eq('teacher_id', id);
  }
  for (const [bucket, list] of Object.entries(files)) {
    for (let i = 0; i < list.length; i += 100) await ad.storage.from(bucket).remove(list.slice(i, i + 100));
  }
  const { error } = await ad.auth.admin.deleteUser(id);
  if (error) return { error: 'Could not delete: ' + error.message };
  await sb.from('admin_alerts').delete().eq('student_id', id);
  refresh();
  return { ok: 'Deleted permanently.' };
}

// ---------- assistant pay ----------
const money = (fd, k) => { const n = Number(String(fd.get(k) ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.min(100000, Math.max(0, Math.round(n * 100) / 100)) : 0; };

export async function savePayRules(_p, fd) {
  const { sb } = await requireAdmin();
  const late_minutes = Math.min(60, Math.max(1, Math.round(Number(fd.get('late_minutes')) || 2)));
  const { error } = await sb.from('assistant_pay_rules').update({
    session_price: money(fd, 'session_price'), late_minutes,
    late_deduction: money(fd, 'late_deduction'), noreply_deduction: money(fd, 'noreply_deduction'),
    updated_at: new Date().toISOString(),
  }).eq('id', true);
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath('/staff', 'layout');
  return { ok: 'Saved.' };
}

// a price for one assistant only (empty = the general price)
export async function saveStaffPrice(fd) {
  const { sb } = await requireAdmin();
  const id = str(fd, 'staff_id', 60);
  if (!UUID.test(id)) return;
  const raw = str(fd, 'session_price', 12);
  await sb.from('staff_permissions').upsert({ staff_id: id, session_price: raw ? money(fd, 'session_price') : null }, { onConflict: 'staff_id' });
  revalidatePath('/staff/pay');
}

export async function addAdjustment(_p, fd) {
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  const kind = fd.get('kind') === 'bonus' ? 'bonus' : 'deduction';
  const amount = money(fd, 'amount');
  if (!UUID.test(staff_id)) return { error: 'Choose a team member.' };
  if (!(amount > 0)) return { error: 'Enter an amount.' };
  const { error } = await sb.from('pay_ledger').insert({ staff_id, kind, amount, note: str(fd, 'note', 300) || null });
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath('/staff/pay');
  return { ok: kind === 'bonus' ? 'Bonus added.' : 'Deduction added.' };
}

// only bonuses and deductions added by hand can be taken back
export async function deleteAdjustment(fd) {
  const { sb } = await requireAdmin();
  await sb.from('pay_ledger').delete().eq('id', str(fd, 'id', 60)).in('kind', ['bonus', 'deduction']).is('task_id', null);
  revalidatePath('/staff/pay');
}

// "Pay out": records the payment and brings the balance back to zero
export async function payOut(_p, fd) {
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  if (!UUID.test(staff_id)) return { error: 'Choose a team member.' };
  const { data, error } = await sb.rpc('pay_out', { p_staff: staff_id, p_note: str(fd, 'note', 300) || null });
  if (error) return { error: 'Could not record the payout.' };
  revalidatePath('/staff/pay');
  return Number(data) > 0 ? { ok: `Paid out EGP ${Number(data).toLocaleString('en')}. The balance is now 0.` } : { error: 'There is nothing to pay out.' };
}
