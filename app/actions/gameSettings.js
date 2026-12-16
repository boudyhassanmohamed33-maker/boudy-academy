'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';

const PRIZE_PIC = /^academy\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The numbers on the page, with their limits and their names for the error message.
const NUMS = [
  ['quest_pass_price', 0, 100000, 'Entry amount', 'مبلغ الاشتراك'],
  ['quest_pass_max', 1, 50, 'Entries per student', 'عدد مرات الدخول لكل طالب'],
  ['trial_lives', 1, 10, 'Lives in the free game', 'عدد المحاولات في اللعب المجاني'],
  ['quest_free_max', 0, 100, 'Free games per student', 'عدد مرات اللعب المجاني لكل طالب'],
  ['quest_points', 0, 1000, 'Streaks per right answer', 'استريكات كل إجابة صحيحة'],
  ['invite_streaks', 0, 1000, 'Streaks per invited friend', 'استريكات كل صديق مدعو'],
  ['watch_points', 0, 1000, 'Streaks for watching a lesson', 'استريكات مشاهدة الدرس'],
  ['homework_points', 0, 1000, 'Streaks for a homework', 'استريكات تسليم الواجب'],
];
const SWITCHES = ['quest_on', 'quest_free_on', 'quest_pass_on', 'quest_facts_on', 'invite_on', 'duels_all_on', 'show_names'];

const text = (fd, k, max) => String(fd.get(k) || '').trim().slice(0, max);

// The admin's «إعدادات اللعبة»: everything in one save.
export async function saveGameSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const row = {};
  for (const [k, lo, hi, en, ar] of NUMS) {
    const raw = String(fd.get(k) ?? '').trim();
    const n = Number(raw);
    if (raw === '' || !Number.isInteger(n) || n < lo || n > hi) {
      return { error: t(`${en}: write a whole number from ${lo} to ${hi}.`, `${ar}: اكتب رقمًا صحيحًا من ${lo} إلى ${hi}.`) };
    }
    row[k] = n;
  }
  for (const k of SWITCHES) row[k] = fd.get(k) === 'on';
  const until = String(fd.get('quest_prize_until') || '').trim();
  if (until && !DATE.test(until)) return { error: t('Prize end date: choose a date again.', 'تاريخ انتهاء الجائزة: اختر التاريخ مرة أخرى.') };
  row.quest_prize_until = until || null;
  row.quest_prize = text(fd, 'quest_prize', 300) || null;
  const pic = String(fd.get('prize_image') || '').trim();
  row.quest_prize_image = PRIZE_PIC.test(pic) ? pic : null;
  row.pay_cash = text(fd, 'pay_cash', 300) || null;
  row.pay_instapay = text(fd, 'pay_instapay', 300) || null;
  row.quest_pass_wallet = text(fd, 'quest_pass_wallet', 300) || null;
  row.quest_pass_proof = text(fd, 'quest_pass_proof', 300) || null;
  const lines = String(fd.get('quest_pitch') || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (lines.length > 30) return { error: t('Facts: 30 lines at most.', 'المعلومات: 30 سطرًا كحد أقصى.') };
  const long = lines.findIndex((x) => x.length > 220);
  if (long >= 0) return { error: t(`Facts: line ${long + 1} is longer than 220 letters.`, `المعلومات: السطر ${long + 1} أطول من 220 حرفًا.`) };
  row.quest_pitch = lines.join('\n') || null;
  const { error } = await sb.from('fun_settings').update(row).eq('id', true);
  if (error) return { error: t('Could not save. Run the round 30 SQL file first.', 'تعذر الحفظ. شغّل ملف SQL الخاص بالتحديث 30 أولًا.') };
  for (const p of ['/staff/game-settings', '/quest', '/staff/quest', '/staff/quest-pass', '/support', '/invite', '/staff/invite', '/staff/fun', '/fun', '/duels', '/dashboard', '/']) revalidatePath(p);
  return { ok: t('Saved. The new settings are live now.', 'تم الحفظ. الإعدادات الجديدة تعمل الآن.') };
}
