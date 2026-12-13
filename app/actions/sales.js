'use server';
import { revalidatePath } from 'next/cache';
import { getMe, requireAdmin } from '@/lib/auth';

const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const phone = (s) => String(s || '').replace(/[^\d+ ]/g, '').trim();

// the sales team (and the admin) add groups, contacts and ideas; the database checks who may do what
async function salesUser() {
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['sales', 'admin'].includes(profile.role)) return null;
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
