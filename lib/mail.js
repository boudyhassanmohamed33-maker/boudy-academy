// E-mail through Brevo's free plan (no own domain needed: one sender address checked once in Brevo).
// Set in Vercel > Environment Variables: BREVO_API_KEY (Sensitive), EMAIL_FROM (the checked sender address),
// and optionally EMAIL_FROM_NAME. Without them nothing is sent and the team pages say how to set it up.
import crypto from 'node:crypto';
import { siteUrl } from './site';

export const mailReady = () => !!(process.env.BREVO_API_KEY || '').trim() && /@/.test(process.env.EMAIL_FROM || '');
const from = () => ({ email: (process.env.EMAIL_FROM || '').trim(), name: (process.env.EMAIL_FROM_NAME || 'BoUdy Academy').trim() });

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okMail = (e) => typeof e === 'string' && e.length <= 200 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

// a link that stops one kind of e-mail for one person: a = announcements (the account), p = exam cards (the parent)
function secret() { return process.env.EMAIL_UNSUB_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'dev-only'; }
export function unsubToken(kind, id) {
  return crypto.createHmac('sha256', secret()).update(`${kind}:${id}`).digest('base64url').slice(0, 32);
}
export function checkUnsub(kind, id, tok) {
  if (!['a', 'p'].includes(kind) || !/^[0-9a-f-]{36}$/i.test(String(id)) || typeof tok !== 'string') return false;
  const want = Buffer.from(unsubToken(kind, id)); const got = Buffer.from(tok);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}
export const unsubUrl = (kind, id) => `${siteUrl()}/unsubscribe?k=${kind}&u=${id}&t=${unsubToken(kind, id)}`;

// send one message to many people: each gets their own copy (nobody sees the others) with their own stop link.
// list: [{ email, name, unsub }]. Returns { sent, failed }.
export async function sendMany(list, subject, html) {
  const out = { sent: 0, failed: 0, ok: new Set() };
  const rows = (list || []).filter((r) => okMail(r.email));
  out.failed += (list || []).length - rows.length;
  if (!mailReady() || !rows.length) { out.failed += rows.length; return out; }
  for (let i = 0; i < rows.length; i += 50) {
    const part = rows.slice(i, i + 50);
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': process.env.BREVO_API_KEY.trim(), 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: from(), subject, htmlContent: html,
          messageVersions: part.map((r) => ({ to: [{ email: r.email, ...(r.name ? { name: String(r.name).slice(0, 70) } : {}) }], params: { unsub: r.unsub || siteUrl() } })),
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) { out.sent += part.length; part.forEach((r) => out.ok.add(r.email)); } else out.failed += part.length;
    } catch { out.failed += part.length; }
  }
  return out;
}
export async function sendOne(to, subject, html, unsub) { return sendMany([{ email: to, unsub }], subject, html); }

// ------------------------------------------------------------------ the look of the e-mails (simple tables, inline styles)
const LOGO = () => `${siteUrl()}/logo-avatar.png`;
function frame(inner, stopText) {
  return `<!doctype html><html lang="ar" dir="rtl"><body style="margin:0;background:#f4f1ec;font-family:Tahoma,Arial,sans-serif;color:#1c1c1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ec;padding:20px 8px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #eadfce">
<tr><td style="background:#1c1c1c;padding:16px 20px" align="center"><img src="${LOGO()}" width="56" height="56" alt="BoUdy Academy" style="border-radius:50%;display:block"><div style="color:#ffb15c;font-weight:bold;font-size:18px;margin-top:6px">BoUdy Academy</div></td></tr>
<tr><td style="padding:22px 22px 8px">${inner}</td></tr>
<tr><td style="padding:10px 22px 20px;font-size:12px;color:#8a8073" align="center">${stopText} <a href="{{params.unsub}}" style="color:#8a8073">إيقاف هذه الرسائل</a></td></tr>
</table></td></tr></table></body></html>`;
}

// an announcement to everyone (a winner gets a celebration card)
export function announceHtml({ title, body, winner }) {
  const text = esc(body).replace(/\n/g, '<br>');
  const win = winner ? `<table role="presentation" width="100%" style="margin:14px 0;background:linear-gradient(135deg,#fff3d6,#ffd98a);border-radius:16px;border:2px solid #f5a623"><tr><td align="center" style="padding:18px">
<div style="font-size:40px;line-height:1">🏆🎉</div>
${winner.photo ? `<img src="${esc(winner.photo)}" width="84" height="84" alt="" style="border-radius:50%;border:4px solid #fff;margin-top:8px">` : ''}
<div style="font-size:14px;color:#6b4300;margin-top:6px">الفائز</div>
<div style="font-size:24px;font-weight:bold;color:#3a2400;direction:ltr">${esc(winner.code)}</div>
${winner.prize ? `<div style="margin-top:6px;font-size:15px;color:#3a2400">${esc(winner.prize)}</div>` : ''}
</td></tr></table>` : '';
  return frame(`<h2 style="margin:0 0 10px;font-size:20px">${esc(title)}</h2>${win}<p style="font-size:15px;line-height:1.8;margin:0 0 12px">${text}</p>
<p style="margin:14px 0 4px" align="center"><a href="${siteUrl()}" style="background:#f07a1a;color:#fff;text-decoration:none;padding:10px 22px;border-radius:999px;font-weight:bold">زيارة الأكاديمية</a></p>`,
  'وصلتك هذه الرسالة لأنك مسجّل في أكاديمية BoUdy.');
}

// the exam card for a school student's parent; a celebration card at or above the admin's mark
export function gradeHtml({ student, exam, course, score, max, cheer }) {
  const pct = max > 0 ? Math.round((score / max) * 100) : 0;
  const n = (v) => (Math.round(Number(v) * 100) / 100).toString();
  const top = cheer
    ? `<div style="font-size:44px;line-height:1">🎉🏅🎉</div><div style="font-size:20px;font-weight:bold;color:#2e7d32;margin-top:6px">نتيجة رائعة! مبروك</div>`
    : `<div style="font-size:36px;line-height:1">📝</div><div style="font-size:18px;font-weight:bold;color:#3a2400;margin-top:6px">نتيجة امتحان جديدة</div>`;
  const bg = cheer ? 'linear-gradient(135deg,#e8f7e9,#c6ecc9)' : 'linear-gradient(135deg,#fff3e3,#ffe2bf)';
  const bd = cheer ? '#43a047' : '#f07a1a';
  return frame(`<p style="font-size:15px;margin:0 0 10px">السلام عليكم ولي أمر الطالب/ة <b>${esc(student)}</b>،</p>
<table role="presentation" width="100%" style="margin:10px 0;background:${bg};border-radius:16px;border:2px solid ${bd}"><tr><td align="center" style="padding:18px">
${top}
<div style="font-size:15px;margin-top:10px;color:#333">${esc(exam)}${course ? ` · ${esc(course)}` : ''}</div>
<div style="font-size:34px;font-weight:bold;margin-top:8px;color:#1c1c1c;direction:ltr">${n(score)} / ${n(max)}</div>
<div style="font-size:14px;color:#555;direction:ltr">${pct}%</div>
</td></tr></table>
<p style="font-size:14px;line-height:1.8;color:#444;margin:8px 0 0">هذه رسالة تلقائية من أكاديمية BoUdy بعد انتهاء الطالب/ة من الامتحان.</p>`,
  'وصلتك هذه الرسالة لأن الأكاديمية سجّلت بريدك كولي أمر.');
}

// the parent's notice: the student is late on a lesson (step 'warn') or the account is on hold (step 'hold')
export function lateHtml({ student, lesson, course, hold }) {
  const head = hold
    ? `<div style="font-size:36px;line-height:1">⛔</div><div style="font-size:18px;font-weight:bold;color:#b3261e;margin-top:6px">تم إيقاف الحساب مؤقتًا</div>`
    : `<div style="font-size:36px;line-height:1">⏰</div><div style="font-size:18px;font-weight:bold;color:#8a4b00;margin-top:6px">تنبيه تأخير</div>`;
  const msg = hold
    ? 'لم يُكمل الطالب/ة مشاهدة الحصة بعد انتهاء المهلة، لذلك تم إيقاف الحساب مؤقتًا. يُرجى التواصل مع الأكاديمية لإعادة فتح الحساب.'
    : 'تجاوز الطالب/ة الموعد المحدد لمشاهدة هذه الحصة. يُرجى متابعته/ا لإكمال المشاهدة، وفي حال استمرار التأخير سيتم إيقاف الحساب مؤقتًا.';
  return frame(`<p style="font-size:15px;margin:0 0 10px">السلام عليكم ولي أمر الطالب/ة <b>${esc(student)}</b>،</p>
<table role="presentation" width="100%" style="margin:10px 0;background:#fff3e3;border-radius:16px;border:2px solid ${hold ? '#b3261e' : '#f07a1a'}"><tr><td align="center" style="padding:18px">
${head}
<div style="font-size:15px;margin-top:10px;color:#333">${esc(lesson)}${course ? ` · ${esc(course)}` : ''}</div>
</td></tr></table>
<p style="font-size:14px;line-height:1.8;color:#444;margin:8px 0 0">${msg}</p>`,
  'وصلتك هذه الرسالة لأن الأكاديمية سجّلت بريدك كولي أمر.');
}
