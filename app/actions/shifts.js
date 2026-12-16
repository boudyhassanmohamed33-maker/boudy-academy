'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';

const hm = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h > 24 || mi > 59 || (h === 24 && mi)) return null;
  return h * 60 + mi;
};

// The admin sets each science assistant's working hours (Cairo time). Waiting questions alert only
// the assistants on duty now. A team member with no hours set is always on duty.
export async function addShift(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const staff_id = String(fd.get('staff_id') || '');
  const { data: who } = await sb.from('profiles').select('id, role').eq('id', staff_id).maybeSingle();
  if (!who || who.role !== 'assistant') return { error: t('Choose a team member.', 'اختر عضوًا من التيم.') };
  const start = hm(fd.get('start')), end = hm(fd.get('end'));
  if (start == null || end == null) return { error: t('Enter the start and end time.', 'اكتب وقت البداية والنهاية.') };
  if (start === end) return { error: t('The end must be after the start.', 'يجب أن تكون النهاية بعد البداية.') };
  const days = fd.getAll('dow').map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!days.length) return { error: t('Tick at least one day.', 'اختر يومًا واحدًا على الأقل.') };
  // a shift past midnight (e.g. 22:00 to 02:00) is saved as two parts
  const rows = [];
  for (const d of [...new Set(days)]) {
    if (end > start) rows.push({ staff_id, dow: d, start_min: start, end_min: end });
    else {
      rows.push({ staff_id, dow: d, start_min: start, end_min: 1440 });
      if (end > 0) rows.push({ staff_id, dow: (d + 1) % 7, start_min: 0, end_min: end });
    }
  }
  const { error } = await sb.from('staff_shifts').insert(rows);
  if (error) return { error: t('Could not save: ', 'تعذّر الحفظ: ') + error.message };
  revalidatePath('/staff/shifts');
  return { ok: t('Working hours saved.', 'تم حفظ مواعيد العمل.') };
}

export async function deleteShift(fd) {
  const { sb } = await requireAdmin();
  await sb.from('staff_shifts').delete().eq('id', String(fd.get('id') || ''));
  revalidatePath('/staff/shifts');
}
