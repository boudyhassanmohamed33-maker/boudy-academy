'use server';
import { revalidatePath } from 'next/cache';
import { getMe, requireAdmin } from '@/lib/auth';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const phone = (s) => String(s || '').replace(/[^\d+ ]/g, '').trim();

// the sales team, the admin team and the admin add groups, contacts and ideas; the database checks who may do what
async function salesUser() {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['sales', 'admin', 'manager'].includes(profile.role)) return null;
  return { sb, user };
}

export async function addGroup(_p, fd) {
  const me = await salesUser();
  if (!me) return { error: 'Not allowed.' };
  const link = str(fd, 'link', 300);
  if (link && !/^https:\/\/\S+$/.test(link)) return { error: 'The link must start with https://' };
  const members = str(fd, 'members', 9) ? Math.max(0, Math.round(Number(fd.get('members')) || 0)) : null;
  const name = str(fd, 'name', 120);
  if (!name) return { error: 'Enter the group name.' };
  const { error } = await me.sb.from('sales_groups').insert({ name, platform: str(fd, 'platform', 40) || null, link: link || null, members, note: str(fd, 'note', 300) || null, added_by: me.user.id });
  if (error) return { error: 'Could not save.' };
  revalidatePath('/sales');
  return { ok: 'Group added.' };
}

export async function addContact(_p, fd) {
  const me = await salesUser();
  if (!me) return { error: 'Not allowed.' };
  const name = str(fd, 'name', 80), number = phone(fd.get('phone'));
  if (!name) return { error: 'Enter a name.' };
  if (!/^\+?[0-9 ]{6,20}$/.test(number)) return { error: 'Enter a valid phone number.' };
  const { error } = await me.sb.from('sales_contacts').insert({ name, phone: number, note: str(fd, 'note', 300) || null, added_by: me.user.id });
  if (error) return { error: 'Could not save.' };
  revalidatePath('/sales');
  return { ok: 'Contact added.' };
}

export async function addIdea(_p, fd) {
  const me = await salesUser();
  if (!me) return { error: 'Not allowed.' };
  const title = str(fd, 'title', 120);
  if (!title) return { error: 'Give the idea a title.' };
  const { error } = await me.sb.from('sales_ideas').insert({ title, details: str(fd, 'details', 3000) || null, added_by: me.user.id });
  if (error) return { error: 'Could not save.' };
  revalidatePath('/sales');
  return { ok: 'Idea sent to the admin.' };
}

// delete a row: the sales member's own rows, or anything for the admin (checked in the database)
export async function deleteSalesItem(fd) {
  const me = await salesUser();
  if (!me) return;
  const table = { group: 'sales_groups', contact: 'sales_contacts', idea: 'sales_ideas' }[String(fd.get('what'))];
  if (!table) return;
  await me.sb.from(table).delete().eq('id', str(fd, 'id', 60));
  revalidatePath('/sales');
}

// the admin comments on an idea and approves, rejects or marks it done
export async function decideIdea(fd) {
  const { sb } = await requireAdmin();
  const status = ['approved', 'rejected', 'done', 'new'].includes(fd.get('status')) ? fd.get('status') : 'new';
  await sb.from('sales_ideas').update({ status, admin_comment: str(fd, 'admin_comment', 1000) || null, decided_at: status === 'new' ? null : new Date().toISOString() }).eq('id', str(fd, 'id', 60));
  revalidatePath('/sales');
}

// ---------- referral codes, coupons, leads (round 10) ----------
const CODE = /^[A-Z0-9]{3,16}$/;
const code = (fd, k = 'code') => str(fd, k, 16).toUpperCase().replace(/[^A-Z0-9]/g, '');

// each sales member makes their own codes; a shared link with ?ref=CODE is counted for them
export async function addRefCode(_p, fd) {
  const me = await salesUser();
  if (!me) return { error: 'Not allowed.' };
  const c = code(fd);
  if (!CODE.test(c)) return { error: 'Use 3 to 16 English letters or numbers, e.g. AHMED10.' };
  const { error } = await me.sb.from('referral_codes').insert({ code: c, owner_id: me.user.id, label: str(fd, 'label', 80) || null });
  if (error) return { error: error.code === '23505' ? 'This code is already taken. Choose another.' : 'Could not save.' };
  revalidatePath('/sales');
  return { ok: `Code ${c} added.` };
}

export async function deleteRefCode(fd) {
  const me = await salesUser();
  if (!me) return;
  await me.sb.from('referral_codes').delete().eq('code', code(fd));
  revalidatePath('/sales');
}

// coupons are made by the admin; students write the code in their WhatsApp message and the admin applies it
export async function saveCoupon(_p, fd) {
  const { sb } = await requireAdmin();
  const c = code(fd);
  if (!CODE.test(c)) return { error: 'Use 3 to 16 English letters or numbers, e.g. RAMADAN20.' };
  const type = fd.get('type') === 'amount' ? 'amount' : 'percent';
  const val = Math.round(Number(fd.get('value')) || 0);
  if (type === 'percent' && !(val >= 1 && val <= 90)) return { error: 'The percent must be between 1 and 90.' };
  if (type === 'amount' && !(val >= 1)) return { error: 'Enter the amount in EGP.' };
  const exp = str(fd, 'expires', 10);
  const expires_at = /^\d{4}-\d{2}-\d{2}$/.test(exp) ? new Date(`${exp}T23:59:00+02:00`).toISOString() : null;
  const max = Math.round(Number(fd.get('max_uses')) || 0);
  const { error } = await sb.from('coupons').insert({
    code: c, percent: type === 'percent' ? val : null, amount: type === 'amount' ? val : null,
    expires_at, max_uses: max > 0 ? max : null, note: str(fd, 'note', 200) || null,
  });
  if (error) return { error: error.code === '23505' ? 'This code already exists.' : 'Could not save.' };
  revalidatePath('/sales');
  return { ok: `Coupon ${c} added.` };
}

export async function couponAction(fd) {
  const { sb } = await requireAdmin();
  const c = code(fd);
  const what = String(fd.get('what'));
  if (what === 'delete') await sb.from('coupons').delete().eq('code', c);
  else if (what === 'use') {
    const { data } = await sb.from('coupons').select('uses').eq('code', c).maybeSingle();
    if (data) await sb.from('coupons').update({ uses: (data.uses || 0) + 1 }).eq('code', c);
  } else if (what === 'on' || what === 'off') await sb.from('coupons').update({ active: what === 'on' }).eq('code', c);
  revalidatePath('/sales');
}

// where a visitor question stands as a lead
export async function setLead(_p, fd) {
  const me = await salesUser();
  if (!me) return { error: 'Not allowed.' };
  const status = ['new', 'contacted', 'interested', 'joined', 'not_interested'].includes(fd.get('lead')) ? fd.get('lead') : 'new';
  const { error } = await me.sb.rpc('set_lead', { p_id: str(fd, 'id', 60), p_status: status, p_note: String(fd.get('note') || '') });
  if (error) return { error: 'Could not save.' };
  revalidatePath('/sales/inquiries');
  return { ok: 'Saved.' };
}
