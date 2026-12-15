'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';

// the admin: switch "invite a friend" on or off and set the streaks for each friend who joins a course
export async function saveInviteSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const n = Math.round(Number(fd.get('invite_streaks')));
  const { error } = await sb.from('fun_settings').update({
    invite_on: fd.get('invite_on') === 'on',
    invite_streaks: Number.isFinite(n) ? Math.max(0, Math.min(1000, n)) : 20,
  }).eq('id', true);
  if (error) return { error: t('Could not save. Run the round 28 SQL file first.', 'تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 28 أولًا.') };
  revalidatePath('/staff/invite'); revalidatePath('/invite');
  return { ok: t('Saved.', 'تم الحفظ.') };
}
