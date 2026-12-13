'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { isAdmin, isManager } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { pushTo } from '@/lib/push';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A message from "BoUdy Academy" to the students the admin or the admin assistant picked.
// Who may send, and that only students receive it, is checked again in the database.
export async function sendBroadcast(_p, fd) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isAdmin(profile) || isManager(profile))) return { error: t('Not allowed.', 'غير مسموح.') };
  const body = String(fd.get('body') ?? '').trim();
  if (!body) return { error: t('Please write the message.', 'برجاء كتابة الرسالة.') };
  if (body.length > 2000) return { error: t('The message is too long (2000 letters at most).', 'الرسالة طويلة جدًا (2000 حرف كحد أقصى).') };
  let ids = [];
  try { ids = JSON.parse(String(fd.get('ids') || '[]')); } catch {}
  ids = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => UUID.test(x)))];
  if (!ids.length) return { error: t('Please choose at least one student.', 'برجاء اختيار طالب واحد على الأقل.') };
  if (ids.length > 20000) return { error: t('Too many students at once.', 'عدد كبير جدًا من الطلاب مرة واحدة.') };
  const audience = String(fd.get('audience') ?? '').trim().slice(0, 300);
  const { data: n, error } = await sb.rpc('send_academy_message', { p_body: body, p_students: ids, p_audience: audience });
  if (error) return { error: t('The message was not sent. Please try again.', 'لم تُرسل الرسالة، برجاء المحاولة مرة أخرى.') };
  after(async () => {
    const { data: ok } = await sb.from('profiles').select('id').in('id', ids.slice(0, 200)).eq('role', 'student');
    let list = (ok || []).map((r) => r.id);
    for (let i = 200; i < ids.length; i += 200) {
      const { data: more } = await sb.from('profiles').select('id').in('id', ids.slice(i, i + 200)).eq('role', 'student');
      list = list.concat((more || []).map((r) => r.id));
    }
    await pushTo(list, { title: 'BoUdy Academy', body: body.slice(0, 160), url: '/ask/academy', tag: 'academy' });
  });
  revalidatePath('/staff/broadcast');
  return { ok: t(`Sent to ${n} ${n === 1 ? 'student' : 'students'}.`, `تم الإرسال إلى ${n} طالب.`), at: Date.now() };
}
