'use server';
import { revalidatePath } from 'next/cache';
import { requireTeacher } from '@/lib/auth';

// Pin a course to the quick-access row at the top of "My teaching" (or take it off).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function togglePin(fd) {
  const { sb, user } = await requireTeacher();
  const id = String(fd.get('subject_id') || '');
  if (!UUID.test(id)) return;
  if (String(fd.get('pin')) === '1') {
    await sb.from('staff_pins').upsert({ staff_id: user.id, subject_id: id }, { onConflict: 'staff_id,subject_id', ignoreDuplicates: true });
  } else {
    await sb.from('staff_pins').delete().eq('staff_id', user.id).eq('subject_id', id);
  }
  revalidatePath('/staff/teach');
}
