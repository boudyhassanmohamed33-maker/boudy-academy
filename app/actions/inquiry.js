'use server';
import { headers, cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { createHash } from 'node:crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { supabaseServer } from '@/lib/supabase/server';
import { LANG_COOKIE, normLang, pick } from '@/lib/i18n';
import { normPhone } from './auth';

// A visitor (student or parent, no account) sends a question.
// Spam guards: a hidden field that people never fill, a minimum time on the form, and limits per number and connection.
export async function sendInquiry(_prev, fd) {
  const lang = normLang((await cookies()).get(LANG_COOKIE)?.value);
  const t = pick(lang);
  if (String(fd.get('website') || '')) return { ok: t('Thank you. We will contact you soon.', 'شكرًا لك، سنتواصل معك قريبًا.') };
  const started = Number(fd.get('t0') || 0);
  if (started && Date.now() - started < 2500) return { error: t('Please take a moment to write your question.', 'برجاء كتابة سؤالك أولًا.') };
  const name = String(fd.get('name') || '').trim().slice(0, 80);
  const asker = fd.get('asker') === 'parent' ? 'parent' : 'student';
  const phone = await normPhone(fd.get('phone'));
  const email = String(fd.get('email') || '').trim().toLowerCase().slice(0, 120);
  const question = String(fd.get('question') || '').trim().slice(0, 1500);
  if (name.length < 2) return { error: t('Please enter your name.', 'برجاء إدخال الاسم.') };
  if (!/^01[0125]\d{8}$/.test(phone)) return { error: t('Please enter a valid 11-digit mobile number starting with 01.', 'برجاء إدخال رقم هاتف صحيح من 11 رقمًا يبدأ بـ 01.') };
  if (email && !/^\S+@\S+\.\S+$/.test(email)) return { error: t('Please check the email address.', 'برجاء مراجعة البريد الإلكتروني.') };
  if (question.length < 5) return { error: t('Please write your question.', 'برجاء كتابة سؤالك.') };
  const h = await headers();
  const ip = (h.get('x-forwarded-for') || h.get('x-real-ip') || '').split(',')[0].trim();
  const ip_hash = ip ? createHash('sha256').update('ba-inq:' + ip).digest('hex').slice(0, 32) : null;
  const { data, error } = await supabaseAdmin().rpc('submit_inquiry', {
    p_name: name, p_asker: asker, p_phone: phone, p_email: email || null, p_question: question, p_lang: lang, p_ip: ip_hash,
  });
  if (error) return { error: t('Your question could not be sent. Please try again.', 'تعذر إرسال سؤالك، برجاء المحاولة مرة أخرى.') };
  if (data === 'limit') return { error: t('You have sent several questions. Please wait an hour, or contact us on WhatsApp.', 'لقد أرسلت عدة أسئلة، برجاء الانتظار ساعة أو التواصل معنا عبر واتساب.') };
  if (data !== 'ok') return { error: t('We are receiving many questions now. Please contact us on WhatsApp.', 'نستقبل عددًا كبيرًا من الأسئلة الآن، برجاء التواصل معنا عبر واتساب.') };
  // a visitor who came from a shared link: note the code on the question
  const ref = String((await cookies()).get('ba_ref')?.value || '');
  if (/^[A-Z0-9]{3,16}$/.test(ref)) {
    await supabaseAdmin().from('inquiries').update({ ref_code: ref }).eq('phone', phone).is('ref_code', null)
      .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString());
  }
  return { ok: t('Thank you. Your question has been sent and the team will contact you soon.', 'شكرًا لك، تم إرسال سؤالك وسيتواصل معك فريق الأكاديمية قريبًا.') };
}

// The admin or sales marks a question answered / closed / new, with a note.
export async function answerInquiry(_prev, fd) {
  const sb = await supabaseServer();
  const status = ['new', 'answered', 'closed'].includes(fd.get('status')) ? fd.get('status') : 'answered';
  const { error } = await sb.rpc('answer_inquiry', { p_id: String(fd.get('id') || ''), p_status: status, p_note: String(fd.get('note') || '') });
  if (error) return { error: 'Not saved. Only the admin, the admin team and the sales team can answer questions.' };
  revalidatePath('/sales/inquiries');
  return { ok: 'Saved.' };
}

export async function deleteInquiry(_prev, fd) {
  const sb = await supabaseServer();
  const { data, error } = await sb.from('inquiries').delete().eq('id', String(fd.get('id') || '')).select('id');
  if (error || !data?.length) return { error: 'Only the admin can delete a question.' };
  revalidatePath('/sales/inquiries');
  return { ok: 'Deleted.' };
}
