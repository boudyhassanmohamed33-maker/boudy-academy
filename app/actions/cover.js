'use server';
import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { requireTeacher } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { canManage } from '@/lib/staff';

const UUID = /^[0-9a-f-]{36}$/;
const MAX = 1024 * 1024;

// Course cover picture: the browser crops it to 16:9 and makes it a JPEG under 1 MB; the server checks it again.
export async function saveCover(_p, fd) {
  const { sb } = await requireTeacher();
  const id = String(fd.get('subject_id') || '');
  if (!UUID.test(id) || !(await canManage(sb, id))) return { error: 'You cannot change this course.' };
  const f = fd.get('cover');
  if (!f || typeof f.arrayBuffer !== 'function' || !f.size) return { error: 'Choose a picture first.' };
  if (f.size > MAX) return { error: 'The picture is larger than 1 MB. Please choose a smaller one.' };
  const buf = Buffer.from(await f.arrayBuffer());
  const jpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const webp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (!jpg && !webp) return { error: 'Please use a JPG or WebP picture.' };
  const ad = supabaseAdmin();
  const { data: old } = await ad.from('subjects').select('cover_path').eq('id', id).single();
  const path = `${id}/${crypto.randomUUID()}.${jpg ? 'jpg' : 'webp'}`;
  const up = await ad.storage.from('covers').upload(path, buf, { contentType: jpg ? 'image/jpeg' : 'image/webp', upsert: false, cacheControl: '31536000' });
  if (up.error) return { error: 'Could not upload: ' + up.error.message };
  const { error } = await ad.from('subjects').update({ cover_path: path }).eq('id', id);
  if (error) { await ad.storage.from('covers').remove([path]); return { error: 'Could not save: ' + error.message }; }
  if (old?.cover_path) await ad.storage.from('covers').remove([old.cover_path]);
  revalidatePath('/', 'layout');
  return { ok: 'Cover saved. Students see it on the course card.' };
}

export async function removeCover(fd) {
  const { sb } = await requireTeacher();
  const id = String(fd.get('subject_id') || '');
  if (!UUID.test(id) || !(await canManage(sb, id))) return;
  const ad = supabaseAdmin();
  const { data: old } = await ad.from('subjects').select('cover_path').eq('id', id).single();
  await ad.from('subjects').update({ cover_path: null }).eq('id', id);
  if (old?.cover_path) await ad.storage.from('covers').remove([old.cover_path]);
  revalidatePath('/', 'layout');
}
