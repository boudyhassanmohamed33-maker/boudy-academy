'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe } from '@/lib/auth';
import { isAdmin, isManager } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TARGETS = ['picked', 'all', 'students', 'assistants', 'teachers', 'person'];

// A message from "BoUdy Academy" (sent by the admin or the admin assistant) to:
// everyone, students only, assistants only, teachers only, one named person, or picked students.
// Nobody can reply to it. It may delete itself 24 hours after each person opens it.
// Who may send and who receives it are checked again in the database.
export async function sendBroadcast(_p, fd) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isAdmin(profile) || isManager(profile))) return { error: t('Not allowed.', 'غير مسموح.') };
  const body = String(fd.get('body') ?? '').trim();
  if (!body) return { error: t('Please write the message.', 'برجاء كتابة الرسالة.') };
  if (body.length > 2000) return { error: t('The message is too long (2000 letters at most).', 'الرسالة طويلة جدًا (2000 حرف كحد أقصى).') };
  const target = TARGETS.includes(String(fd.get('target'))) ? String(fd.get('target')) : 'picked';
  let ids = [];
  if (target === 'picked') {
    try { ids = JSON.parse(String(fd.get('ids') || '[]')); } catch {}
    ids = [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => UUID.test(x)))];
    if (!ids.length) return { error: t('Please choose at least one student.', 'برجاء اختيار طالب واحد على الأقل.') };
    if (ids.length > 20000) return { error: t('Too many students at once.', 'عدد كبير جدًا من الطلاب مرة واحدة.') };
  }
  const person = String(fd.get('person') || '');
  if (target === 'person' && !UUID.test(person)) return { error: t('Please choose the person.', 'برجاء اختيار الشخص.') };
  const vanish = fd.get('vanish') === 'on';
  const audience = String(fd.get('audience') ?? '').trim().slice(0, 300);
  const { data: res, error } = await sb.rpc('send_academy_message2', {
    p_body: body, p_target: target, p_person: target === 'person' ? person : null,
    p_students: target === 'picked' ? ids : null, p_audience: audience, p_vanish: vanish,
  });
  if (error) {
    if (/no one/.test(error.message || '')) return { error: t('Nobody matches this choice yet.', 'لا يوجد مستلمون لهذا الاختيار بعد.') };
    return { error: t('The message was not sent. Please try again.', 'لم تُرسل الرسالة، برجاء المحاولة مرة أخرى.') };
  }
  const n = Number(res?.n) || 0;
  const mid = res?.id;
  // phone notifications: students open their academy messages, team members their own inbox
  after(async () => {
    try {
      const ad = supabaseAdmin();
      const { data: who } = await ad.rpc('academy_message_people', { p_message: mid });
      const list = (who || []).map((r) => (typeof r === 'string' ? r : r.academy_message_people)).filter(Boolean);
      const studentsList = [], team = [];
      for (let i = 0; i < list.length; i += 300) {
        const { data } = await ad.from('profiles').select('id, role').in('id', list.slice(i, i + 300));
        for (const p of data || []) (p.role === 'student' ? studentsList : team).push(p.id);
      }
      if (studentsList.length) await pushTo(studentsList, { title: 'BoUdy Academy', body: body.slice(0, 160), url: '/ask/academy', tag: 'academy' });
      if (team.length) await pushTo(team, { title: 'BoUdy Academy', body: body.slice(0, 160), url: '/staff/inbox', tag: 'academy' });
    } catch (e) { console.error('[push] broadcast', String(e?.message || e).slice(0, 200)); }
  });
  revalidatePath('/staff/broadcast');
  return { ok: t(`Sent to ${n} ${n === 1 ? 'person' : 'people'}.`, `تم الإرسال إلى ${n}.`), at: Date.now() };
}
