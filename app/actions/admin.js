'use server';
import { requireAdmin } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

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
  if (!target || target.role !== 'student') return { error: 'Only student accounts can be reset here.' };
  const { error } = await ad.auth.admin.updateUserById(id, { password });
  if (error) return { error: 'Could not update: ' + error.message };
  return { ok: 'Password updated. Share it with the student privately.' };
}
