import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Phone / computer notifications that arrive even when the site is closed (web push).
// Turned off (does nothing, never fails) until the VAPID keys are added in Vercel.
// Browsers that left (uninstalled, notifications turned off) are removed when the push service says so.

export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);

let lib = null;
async function webpush() {
  if (lib) return lib;
  const m = await import('web-push');
  const w = m.default || m;
  w.setVapidDetails(process.env.VAPID_SUBJECT || 'https://boudy-academy.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  lib = w;
  return w;
}

const safeUrl = (u) => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? u : '/');

// userIds: who gets it. msg: { title, body, url, tag }
export async function pushTo(userIds, msg) {
  try {
    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (!ids.length || !pushReady()) return 0;
    const admin = supabaseAdmin();
    const subs = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await admin.from('push_subs').select('id, endpoint, p256dh, auth').in('user_id', ids.slice(i, i + 300));
      subs.push(...(data || []));
    }
    if (!subs.length) return 0;
    const w = await webpush();
    const payload = JSON.stringify({
      title: String(msg.title || 'BoUdy Academy').slice(0, 80),
      body: String(msg.body || '').slice(0, 180),
      url: safeUrl(msg.url),
      tag: String(msg.tag || 'boudy').slice(0, 60),
    });
    const dead = [];
    let sent = 0;
    for (let i = 0; i < subs.length; i += 25) {
      const part = subs.slice(i, i + 25);
      const res = await Promise.allSettled(part.map((s) => w.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high', timeout: 8000 })));
      res.forEach((r, k) => {
        if (r.status === 'fulfilled') sent++;
        else if ([404, 410].includes(r.reason?.statusCode)) dead.push(part[k].id);
      });
    }
    if (dead.length) await admin.from('push_subs').delete().in('id', dead);
    return sent;
  } catch {
    return 0;
  }
}

// a new message in a chat: from the student → the team members who should see it; from the team → the student
export async function pushChat(chatId, fromStaff, preview) {
  try {
    if (!pushReady()) return;
    const admin = supabaseAdmin();
    const { data: c } = await admin.from('chats').select('id, title, student_id, subjects(name)').eq('id', chatId).maybeSingle();
    if (!c) return;
    if (fromStaff) {
      const { data: p } = await admin.from('profiles').select('lang').eq('id', c.student_id).maybeSingle();
      const ar = p?.lang === 'ar';
      await pushTo([c.student_id], {
        title: ar ? 'BoUdy Academy: رد جديد' : 'BoUdy Academy: new reply',
        body: `${c.title}${preview ? ' · ' + preview : ''}`,
        url: `/ask/${c.id}`, tag: `chat-${c.id}`,
      });
    } else {
      const { data: staff } = await admin.rpc('push_chat_staff', { p_chat: chatId });
      const ids = (staff || []).map((r) => (typeof r === 'string' ? r : r.push_chat_staff)).filter(Boolean);
      await pushTo(ids, {
        title: 'سؤال جديد من طالب · New question',
        body: `${c.subjects?.name || ''} · ${c.title}${preview ? ' · ' + preview : ''}`,
        url: `/staff/chats/${c.id}`, tag: `chat-${c.id}`,
      });
    }
  } catch {}
}
