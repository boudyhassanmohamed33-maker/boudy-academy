'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';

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
  const { t } = await getT();
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id) || id === user.id) return { error: t('This account cannot be removed.', 'لا يمكن إزالة هذا الحساب.') };
  const { error } = await sb.rpc('admin_remove_account', { p_id: id });
  if (error) return { error: t('This account cannot be removed.', 'لا يمكن إزالة هذا الحساب.') };
  const { error: e2 } = await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: BAN });
  refresh();
  return { ok: e2 ? 'Removed from the site. The login could not be switched off, so the account is also banned on the site.' : 'Removed. You can bring it back from the Removed list.' };
}

// "Restore": back exactly as it was (courses, chats, payments, ban state)
export async function restoreAccount(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id)) return { error: t('Not found.', 'غير موجود.') };
  const { error: e1 } = await supabaseAdmin().auth.admin.updateUserById(id, { ban_duration: 'none' });
  if (e1) return { error: t('The login could not be switched back on. Please try again.', 'تعذر إعادة تفعيل الدخول. حاول مرة أخرى.') };
  const { error } = await sb.rpc('admin_restore_account', { p_id: id });
  if (error) return { error: t('Could not restore. Please try again.', 'تعذرت الاستعادة. حاول مرة أخرى.') };
  refresh();
  return { ok: t('Restored. The account can sign in again.', 'تمت الاستعادة، ويمكن للحساب تسجيل الدخول مرة أخرى.') };
}

// "Delete permanently": only from the Removed list, after typing the email. Cannot be undone.
// A student loses everything (courses, chats, exams, payments, devices, files).
// A team member loses the login; their past chat replies stay, shown as "Former team member".
export async function deleteForever(_p, fd) {
  const { t } = await getT();
  const { sb, user } = await requireAdmin();
  const id = str(fd, 'id', 60);
  if (!UUID.test(id) || id === user.id) return { error: t('This account cannot be deleted.', 'لا يمكن حذف هذا الحساب.') };
  const ad = supabaseAdmin();
  const { data: p } = await ad.from('profiles').select('id, email, role, removed_at, avatar_path').eq('id', id).maybeSingle();
  if (!p || p.role === 'admin') return { error: t('This account cannot be deleted.', 'لا يمكن حذف هذا الحساب.') };
  if (!p.removed_at) return { error: t('Remove the account first. It can be deleted for good only from the Removed list.', 'أزل الحساب أولًا، فالحذف النهائي متاح فقط من قائمة الحسابات المُزالة.') };
  if (str(fd, 'confirm', 200).toLowerCase() !== String(p.email || '').toLowerCase()) return { error: t('Type the account email exactly to confirm.', 'اكتب البريد الإلكتروني للحساب كما هو للتأكيد.') };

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
  if (error) return { error: t('Could not delete: ', 'تعذر الحذف: ') + error.message };
  await sb.from('admin_alerts').delete().eq('student_id', id);
  refresh();
  return { ok: t('Deleted permanently.', 'تم الحذف نهائيًا.') };
}

// ---------- assistant pay ----------
const money = (fd, k) => { const n = Number(String(fd.get(k) ?? '').replace(/[^\d.]/g, '')); return Number.isFinite(n) ? Math.min(100000, Math.max(0, Math.round(n * 100) / 100)) : 0; };

export async function savePayRules(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const late_minutes = Math.min(60, Math.max(1, Math.round(Number(fd.get('late_minutes')) || 2)));
  const { error } = await sb.from('assistant_pay_rules').update({
    session_price: money(fd, 'session_price'), late_minutes,
    late_deduction: money(fd, 'late_deduction'), noreply_deduction: money(fd, 'noreply_deduction'),
    updated_at: new Date().toISOString(),
  }).eq('id', true);
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff', 'layout');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// a price for one assistant only (empty = the general price)
export async function saveStaffPrice(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = str(fd, 'staff_id', 60);
  if (!UUID.test(id)) return { error: t('Choose a team member.', 'اختر عضو الفريق.') };
  const raw = str(fd, 'session_price', 12);
  const { error } = await sb.from('staff_permissions').upsert({ staff_id: id, session_price: raw ? money(fd, 'session_price') : null }, { onConflict: 'staff_id' });
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/pay');
  return { ok: raw ? t('Saved. This member now has their own price.', 'تم الحفظ، وأصبح لهذا العضو سعر خاص.') : t('Saved. This member now follows the general price.', 'تم الحفظ، وأصبح هذا العضو يتبع السعر العام.') };
}

// One place for money the admin adds by hand: «قبض» (pay he sets directly, +), bonus (+), deduction (−),
// advance «سلفة» (taken early from the pay, −; it can take the balance below zero)
const ADJ = ['wage', 'bonus', 'deduction', 'advance'];
export async function addAdjustment(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  const kind = ADJ.includes(String(fd.get('kind'))) ? String(fd.get('kind')) : 'bonus';
  const amount = money(fd, 'amount');
  const note = str(fd, 'note', 300);
  if (!UUID.test(staff_id)) return { error: t('Choose a team member.', 'اختر عضو الفريق.') };
  if (!(amount > 0)) return { error: t('Enter an amount.', 'اكتب المبلغ.') };
  if (kind === 'deduction' && !note) return { error: t('Write the reason. The team member sees it.', 'اكتب سبب الخصم، فهو يظهر لعضو الفريق.') };
  const { error } = await sb.from('pay_ledger').insert({ staff_id, kind, amount, note: note || null });
  if (error) return { error: t('Could not save: ', 'تعذر الحفظ: ') + error.message };
  revalidatePath('/staff/pay');
  revalidatePath('/staff/finance');
  revalidatePath('/staff/tasks');
  const ok = {
    wage: t('Pay added.', 'تم تسجيل القبض.'),
    bonus: t('Bonus added.', 'تمت إضافة المكافأة.'),
    deduction: t('Deduction added.', 'تمت إضافة الخصم.'),
    advance: t('Advance recorded. It comes off their pay.', 'تم تسجيل السلفة، وتُخصم من القبض.'),
  };
  return { ok: ok[kind] };
}

// only entries added by hand here (not task amounts) can be taken back
export async function deleteAdjustment(fd) {
  const { sb } = await requireAdmin();
  await sb.from('pay_ledger').delete().eq('id', str(fd, 'id', 60)).in('kind', ADJ).is('task_id', null);
  revalidatePath('/staff/pay');
  revalidatePath('/staff/finance');
  revalidatePath('/staff/tasks');
}

// "Pay out": records what was handed over (the whole balance or part of it) and lowers the balance by that much
export async function payOut(_p, fd) {
  const { t } = await getT();
  const { sb } = await requireAdmin();
  const staff_id = str(fd, 'staff_id', 60);
  if (!UUID.test(staff_id)) return { error: t('Choose a team member.', 'اختر عضو الفريق.') };
  // any amount above 0 up to the balance (part now, the rest later); empty = the whole balance
  const raw = str(fd, 'amount', 12).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const amount = raw ? Math.round(Number(raw) * 100) / 100 : null;
  if (amount !== null && !(Number.isFinite(amount) && amount > 0)) return { error: t('Enter the amount you paid.', 'اكتب المبلغ الذي صرفته.') };
  const { data, error } = await sb.rpc('pay_out_amount', { p_staff: staff_id, p_amount: amount, p_note: str(fd, 'note', 300) || null });
  if (error) {
    const m = String(error.message || '');
    if (m.includes('more than balance')) return { error: t('The amount is more than the balance.', 'المبلغ أكبر من الرصيد الحالي.') };
    if (m.includes('nothing to pay')) return { error: t('There is nothing to pay out.', 'لا يوجد رصيد مستحق للصرف.') };
    return { error: t('Could not record the payout.', 'تعذر تسجيل الصرف.') };
  }
  const { data: left } = await sb.rpc('staff_balance', { p_staff: staff_id });
  revalidatePath('/staff/pay');
  const paid = Number(data || 0).toLocaleString('en'), rest = Math.max(0, Number(left || 0)).toLocaleString('en');
  return { ok: t(`Paid out EGP ${paid}. Remaining balance: EGP ${rest}.`, `تم صرف ${paid} ج.م، والرصيد المتبقي ${rest} ج.م.`) };
}
