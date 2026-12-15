'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, requireAdminOrManager } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mailReady, sendMany, sendOne, announceHtml, unsubUrl } from '@/lib/mail';
import { isWorld } from '@/lib/quest/world';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd, k, n = 300) => String(fd.get(k) ?? '').trim().slice(0, n);
const MAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// Brevo's free plan sends up to 300 e-mails a day; one press sends up to this many
const BATCH = 250;

// ------------------------------------------------------------------ the parent's e-mail (admin and admin team only)
export async function setParentEmail(_p, fd) {
  await requireAdminOrManager();
  const { t } = await getT();
  const id = String(fd.get('id') || '');
  const email = str(fd, 'parent_email', 200).toLowerCase();
  if (!UUID.test(id)) return { error: t('Unknown student.', 'طالب غير معروف.') };
  if (email && (!MAIL.test(email) || email.length > 200)) return { error: t('This e-mail does not look right.', 'هذا البريد غير صحيح.') };
  const { error } = await supabaseAdmin().from('profiles').update({ parent_email: email || null, parent_optout: false }).eq('id', id).eq('role', 'student');
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath(`/staff/students/${id}`);
  return { ok: email ? t('Saved. Exam results will go to this e-mail.', 'تم الحفظ. ستصل نتائج الامتحانات لهذا البريد.') : t('Removed.', 'تم الحذف.') };
}

// the admin: exam cards on or off, and the mark (%) from which the card is a celebration
export async function saveMailSettings(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const pct = Math.max(1, Math.min(100, Math.round(Number(fd.get('cheer')) || 90)));
  const { error } = await sb.from('fun_settings').update({ parent_mail_on: fd.get('on') === 'on', parent_cheer_pct: pct }).eq('id', true);
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  // late watching: hours between the warning and the hold (round 28 column, saved on its own)
  if (fd.has('late_hours')) {
    const h = Math.max(1, Math.min(336, Math.round(Number(fd.get('late_hours')) || 24)));
    const { error: e2 } = await sb.from('fun_settings').update({ late_grace_hours: h }).eq('id', true);
    if (e2) return { error: t('Saved, but not the hours before the hold: run the round 28 SQL file first.', 'تم الحفظ، عدا ساعات المهلة قبل الإيقاف: شغّل ملف SQL الخاص بالتحديث 28 أولًا.') };
  }
  revalidatePath('/staff/emails');
  return { ok: t('Saved.', 'تم الحفظ.') };
}

// a test message to the admin's own e-mail, to check the setup
export async function sendTestMail() {
  const { profile, user } = await requireAdmin();
  const { t } = await getT();
  if (!mailReady()) return { error: t('E-mail is not set up yet (see the steps on this page).', 'البريد غير مُعد بعد (راجع الخطوات في هذه الصفحة).') };
  const r = await sendOne(profile.email, 'رسالة تجربة · أكاديمية BoUdy', announceHtml({ title: 'رسالة تجربة', body: 'إذا وصلتك هذه الرسالة فإرسال البريد يعمل.' }), unsubUrl('a', user.id));
  return r.sent ? { ok: t(`Sent to ${profile.email}. Check the inbox and the spam folder.`, `تم الإرسال إلى ${profile.email}. راجع البريد الوارد ومجلد الرسائل غير المرغوب فيها.`) }
    : { error: t('The mail service refused it. Check the key and the sender e-mail.', 'رفضت خدمة البريد الإرسال. راجع المفتاح وبريد المرسل.') };
}

// ------------------------------------------------------------------ announcement e-mails
export async function createCampaign(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const subject = str(fd, 'subject', 150); const body = str(fd, 'body', 5000);
  if (!subject || !body) return { error: t('Write the subject and the message.', 'اكتب العنوان والرسالة.') };
  const audience = fd.get('audience') === 'everyone' ? 'everyone' : 'students';
  const { error } = await sb.from('email_campaigns').insert({ subject, body, audience });
  if (error) return { error: t('Could not save.', 'تعذر الحفظ.') };
  revalidatePath('/staff/emails');
  return { ok: t('Saved. Press "Send" to send the first batch.', 'تم الحفظ. اضغط «إرسال» لإرسال أول دفعة.') };
}

async function winnerCard(ad, winnerId) {
  if (!winnerId) return null;
  const { data: w } = await ad.from('quest_winners').select('code, avatar_path, prize').eq('id', winnerId).maybeSingle();
  if (!w) return null;
  let photo = null;
  if (w.avatar_path) { const { data } = await ad.storage.from('avatars').createSignedUrl(w.avatar_path, 60 * 60 * 24 * 30); photo = data?.signedUrl || null; }
  return { code: w.code || '', prize: w.prize || '', photo };
}

// send the next batch of one announcement to those who have not had it yet (and did not stop announcements)
export async function sendCampaignBatch(fd) {
  await requireAdmin();
  const id = String(fd.get('id') || '');
  if (!UUID.test(id) || !mailReady()) return;
  const ad = supabaseAdmin();
  const { data: c } = await ad.from('email_campaigns').select('*').eq('id', id).maybeSingle();
  if (!c || c.done) return;
  let q = ad.from('profiles').select('id, email, full_name').eq('blocked', false).eq('email_optout', false).is('removed_at', null).eq('is_test', false).not('email', 'is', null);
  if (c.audience === 'students') q = q.eq('role', 'student');
  const [{ data: people }, { data: had }] = await Promise.all([q.order('created_at').limit(20000), ad.from('email_sends').select('profile_id').eq('campaign_id', id).limit(20000)]);
  const seen = new Set((had || []).map((x) => x.profile_id));
  const todo = (people || []).filter((p) => !seen.has(p.id) && MAIL.test(p.email || '')).slice(0, BATCH);
  if (!todo.length) { await ad.from('email_campaigns').update({ done: true }).eq('id', id); revalidatePath('/staff/emails'); return; }
  const html = announceHtml({ title: c.subject, body: c.body, winner: await winnerCard(ad, c.winner_id) });
  const r = await sendMany(todo.map((p) => ({ email: p.email, name: p.full_name, unsub: unsubUrl('a', p.id) })), c.subject, html);
  // only those whose copy went out are marked; the rest are tried again on the next press
  const went = todo.filter((p) => r.ok.has(p.email));
  if (went.length) await ad.from('email_sends').upsert(went.map((p) => ({ campaign_id: id, profile_id: p.id })), { ignoreDuplicates: true });
  const left = (people || []).filter((p) => !seen.has(p.id) && MAIL.test(p.email || '')).length - went.length;
  await ad.from('email_campaigns').update({ sent: c.sent + r.sent, failed: c.failed + r.failed, last_at: new Date().toISOString(), done: left <= 0 }).eq('id', id);
  revalidatePath('/staff/emails');
}

export async function deleteCampaign(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await sb.from('email_campaigns').delete().eq('id', id);
  revalidatePath('/staff/emails');
}

// ------------------------------------------------------------------ the game's winner
export async function announceWinner(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const world = String(fd.get('world') || ''); const student = String(fd.get('student') || '');
  if (!isWorld(world) || !UUID.test(student)) return { error: t('Not allowed.', 'غير مسموح.') };
  const prize = str(fd, 'prize', 300); const note = str(fd, 'note', 300);
  const { data: wid, error } = await sb.rpc('quest_announce', { p_world: world, p_student: student, p_prize: prize, p_note: note });
  if (error) return { error: t('Could not announce: this student has not played this world.', 'تعذر الإعلان: هذا الطالب لم يلعب في هذا العالم.') };
  if (fd.get('email') === 'on' && wid) {
    const { data: w } = await sb.from('quest_winners').select('code').eq('id', wid).maybeSingle();
    await sb.from('email_campaigns').insert({
      subject: `🏆 فائز تحدّي BoUdy: ${w?.code || ''}`,
      body: `مبروك للفائز ${w?.code || ''}${prize ? ` بـ ${prize}` : ''}!${note ? `\n${note}` : ''}\nالعب تحدّي BoUdy وحاول أن تكون الفائز القادم.`,
      audience: 'everyone', winner_id: wid,
    });
  }
  revalidatePath('/', 'layout');
  return { ok: fd.get('email') === 'on'
    ? t('Announced. Everyone sees the celebration; send the e-mail from Academy e-mails.', 'تم الإعلان. يرى الجميع الاحتفال، وأرسل البريد من «رسائل البريد».')
    : t('Announced. Everyone sees the celebration.', 'تم الإعلان. يرى الجميع الاحتفال.') };
}

export async function hideWinner(fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get('id') || '');
  if (UUID.test(id)) await sb.from('quest_winners').update({ shown: false }).eq('id', id);
  revalidatePath('/', 'layout');
}
