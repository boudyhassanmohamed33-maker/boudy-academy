'use server';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Admin only: give a student a new password. Passwords are never stored or shown; the old one is replaced.
export async function setStudentPassword(_p, fd) {
  await requireAdmin();
  const id = String(fd.get('id') || '');
  const password = String(fd.get('password') || '');
  if (!UUID.test(id)) return { error: 'Unknown account.' };
  if (password.length < 8 || password.length > 72) return { error: 'Use 8 to 72 characters.' };
  const ad = supabaseAdmin();
  const { data: target } = await ad.from('profiles').select('id, role').eq('id', id).maybeSingle();
  if (!target || target.role === 'admin') return { error: 'This password cannot be changed here.' };
  const { error } = await ad.auth.admin.updateUserById(id, { password });
  if (error) return { error: 'Could not update: ' + error.message };
  return { ok: 'Password updated. Share it with the account owner privately.' };
}

// Admin only: phone book of the office team (people who may have no account on the site)
export async function addContact(_p, fd) {
  const { sb } = await requireAdmin();
  const name = String(fd.get('name') || '').trim().slice(0, 80);
  const job = String(fd.get('job') || '').trim().slice(0, 80) || null;
  const note = String(fd.get('note') || '').trim().slice(0, 200) || null;
  const phone = String(fd.get('phone') || '').replace(/[^\d+ ]/g, '').trim().slice(0, 20);
  if (!name) return { error: 'Enter a name.' };
  if (!/^\+?[0-9 ]{6,20}$/.test(phone)) return { error: 'Enter a phone number.' };
  const { error } = await sb.from('team_contacts').insert({ name, job, phone, note });
  if (error) return { error: 'Could not save: ' + error.message };
  revalidatePath('/staff/team');
  return { ok: `Saved ${name}.` };
}

export async function deleteContact(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return;
  await sb.from('team_contacts').delete().eq('id', id);
  revalidatePath('/staff/team');
}
