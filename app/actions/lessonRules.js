'use server';
import { revalidatePath } from 'next/cache';
import { requireTeacher } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairoToISO } from '@/lib/cairoTime';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// the course teacher (or the admin) sets a lesson's watching deadline and how many times each student can play it
export async function saveWatchRules(_p, fd) {
  const { sb } = await requireTeacher();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id)) return { error: t('Unknown lesson.', 'درس غير معروف.') };
  const txt = String(fd.get('watch_by') || '').trim();
  const watch_by = txt ? cairoToISO(txt) : null;
  if (txt && !watch_by) return { error: t('Check the date.', 'راجع التاريخ.') };
  const max_views = Math.max(0, Math.min(100, parseInt(String(fd.get('max_views') ?? '3'), 10) || 0));
  const { data, error } = await sb.from('lessons').update({ watch_by, max_views }).eq('id', id).select('id, subject_id');
  if (error) return { error: t('Could not save. Run the round 28 SQL file first.', 'تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 28 أولًا.') };
  if (!data?.length) return { error: t('Not allowed.', 'غير مسموح.') };
  revalidatePath(`/staff/lesson/${id}`);
  return { ok: t('Saved.', 'تم الحفظ.') };
}
