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
  // the subject must be a mailto: address or an https address, or Apple and others refuse every notification
  const subj = String(process.env.VAPID_SUBJECT || '').trim();
  const subject = /^mailto:\S+@\S+$/.test(subj) || /^https:\/\/[^\s/]+/.test(subj) ? subj
    : /^\S+@\S+\.\S+$/.test(subj) ? `mailto:${subj}` : 'https://boudy-academy.vercel.app';
  w.setVapidDetails(subject, String(process.env.VAPID_PUBLIC_KEY).trim(), String(process.env.VAPID_PRIVATE_KEY).trim());
  lib = w;
  return w;
}

const safeUrl = (u) => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? u : '/');

// userIds: who gets it. msg: { title, body, url, tag }.
// Returns how many devices got it; with { detail: true } returns { devices, sent, failed: [codes] } (for the test button).
// Failures are written to the server log (Vercel > Logs) with the push service's answer, never silently lost.
export async function pushTo(userIds, msg, opts = {}) {
  const result = { devices: 0, sent: 0, failed: [] };
  const done = () => (opts.detail ? result : result.sent);
  try {
    const ids = [...new Set((userIds || []).filter(Boolean))];
    if (!ids.length || !pushReady()) return done();
    const admin = supabaseAdmin();
    const subs = [];
    for (let i = 0; i < ids.length; i += 300) {
      const { data } = await admin.from('push_subs').select('id, endpoint, p256dh, auth').in('user_id', ids.slice(i, i + 300));
      subs.push(...(data || []));
    }
    result.devices = subs.length;
    if (!subs.length) return done();
    const w = await webpush();
    const payload = JSON.stringify({
      title: String(msg.title || 'BoUdy Academy').slice(0, 80),
      body: String(msg.body || '').slice(0, 180),
      url: safeUrl(msg.url),
      tag: String(msg.tag || 'boudy').slice(0, 60),
    });
    const dead = [];
    for (let i = 0; i < subs.length; i += 25) {
      const part = subs.slice(i, i + 25);
      const res = await Promise.allSettled(part.map((s) => w.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high', timeout: 8000 })));
      res.forEach((r, k) => {
        if (r.status === 'fulfilled') { result.sent++; return; }
        const code = r.reason?.statusCode || 0;
        result.failed.push(code);
        if ([404, 410].includes(code)) dead.push(part[k].id);
        else console.error('[push] failed', code, host(part[k].endpoint), String(r.reason?.body || r.reason?.message || '').slice(0, 200));
      });
    }
    if (dead.length) await admin.from('push_subs').delete().in('id', dead);
    return done();
  } catch (e) {
    console.error('[push] error', String(e?.message || e).slice(0, 200));
    result.failed.push(-1);
    return done();
  }
}
function host(u) { try { return new URL(u).host; } catch { return '?'; } }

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
  } catch (e) { console.error('[push] chat', String(e?.message || e).slice(0, 200)); }
}

// round 32: who hears about a student's request or file. A hidden student's news goes to the admin only; a teacher
// hears about access requests only when they collect the money themselves (otherwise the admin opens the course).
export async function keepRecipients(ids, studentId, { teacherMustCollect = false } = {}) {
  const list = [...new Set((ids || []).filter(Boolean))];
  if (!list.length) return list;
  try {
    const ad = supabaseAdmin();
    const [{ data: st }, { data: ppl }, { data: terms }] = await Promise.all([
      studentId ? ad.from('profiles').select('hidden').eq('id', studentId).maybeSingle() : { data: null },
      ad.from('profiles').select('id, role').in('id', list),
      teacherMustCollect ? ad.from('teacher_terms').select('staff_id, collects_self').in('staff_id', list) : { data: [] },
    ]);
    const role = Object.fromEntries((ppl || []).map((p) => [p.id, p.role]));
    const collects = new Set((terms || []).filter((x) => x.collects_self).map((x) => x.staff_id));
    return list.filter((id) => {
      if (role[id] === 'admin') return true;
      if (st?.hidden) return false;
      if (teacherMustCollect && role[id] === 'teacher') return collects.has(id);
      return true;
    });
  } catch { return list; }
}
