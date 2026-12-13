'use server';
import crypto from 'node:crypto';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { requireStudent } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { createIntention, paymobEnabled } from '@/lib/paymob';
import { termPrice } from '@/lib/util';
import { paymentsEnabled } from '@/lib/site';

export async function setUniversity(fd) {
  const { sb, user } = await requireStudent();
  const uni = String(fd.get('university_id') || '');
  await sb.from('profiles').update({ university_id: uni }).eq('id', user.id);
  revalidatePath('/subjects');
  redirect('/subjects');
}

export async function updateName(_p, fd) {
  const { sb, user } = await requireStudent();
  const full_name = String(fd.get('full_name') || '').trim();
  if (full_name.length < 3) return { error: 'اكتب اسمك بالكامل.' };
  await sb.from('profiles').update({ full_name }).eq('id', user.id);
  revalidatePath('/account');
  return { ok: 'اتحفظ.' };
}

// Starts a Paymob payment. The subscription is created ONLY by the webhook after Paymob confirms.
export async function startPayment(fd) {
  const { user, profile } = await requireStudent();
  const subjectId = String(fd.get('subject_id') || '');
  if (!paymobEnabled()) redirect(`/subjects/${subjectId}`);
  const plan = fd.get('plan') === 'term' ? 'term' : 'month';
  const ad = supabaseAdmin();
  const { data: s } = await ad.from('subjects').select('*').eq('id', subjectId).eq('published', true).single();
  if (!s) redirect('/subjects');
  const amount = plan === 'term' ? termPrice(s) : Number(s.month_price);
  if (!(amount > 0)) redirect(`/subjects/${subjectId}?pay=free`);
  const reference = `BA-${crypto.randomUUID()}`;
  const { data: pay, error } = await ad.from('payments').insert({
    student_id: user.id, subject_id: s.id, plan, amount, special_reference: reference,
  }).select('id').single();
  if (error) redirect(`/subjects/${subjectId}?pay=error`);
  let url;
  try {
    const r = await createIntention({
      amountEGP: amount,
      itemName: `${s.name} - ${plan === 'term' ? 'ترم' : 'شهر'}`,
      reference,
      customer: { name: profile.full_name, phone: profile.phone, email: profile.email },
    });
    await ad.from('payments').update({ paymob_order_id: String(r.orderId || '') }).eq('id', pay.id);
    url = r.checkoutUrl;
  } catch (e) {
    console.error(e);
    await ad.from('payments').update({ status: 'failed' }).eq('id', pay.id);
    redirect(`/subjects/${subjectId}?pay=error`);
  }
  redirect(url);
}

// Student says "I paid" by Vodafone Cash / InstaPay. The amount is worked out here, never taken from the form.
// Nothing opens until the subject's teacher approves the request in the dashboard.
export async function requestManualPayment(_p, fd) {
  const { user } = await requireStudent();
  if (!paymentsEnabled()) return { error: 'الدفع مش شغال على الموقع.' };
  const subjectId = String(fd.get('subject_id') || '');
  const plan = fd.get('plan') === 'term' ? 'term' : 'month';
  const sender = String(fd.get('sender') || '').trim().slice(0, 60);
  const receipt = String(fd.get('receipt_path') || '') || null;
  if (sender.length < 3) return { error: 'اكتب الرقم أو الاسم اللي حوّلت منه، علشان المدرس يلاقي التحويل.' };
  if (receipt && (!receipt.startsWith(user.id + '/') || receipt.includes('..'))) return { error: 'الصورة مش مقبولة.' };
  const ad = supabaseAdmin();
  const { data: s } = await ad.from('subjects').select('*').eq('id', subjectId).eq('published', true).single();
  if (!s) return { error: 'المادة مش موجودة.' };
  const { data: ps } = await ad.from('pay_settings').select('teacher_id').eq('teacher_id', s.teacher_id).maybeSingle();
  if (!ps) return { error: 'المدرس لسه ما حطش طريقة الدفع.' };
  const { data: waiting } = await ad.from('payments').select('id').eq('student_id', user.id).eq('subject_id', s.id)
    .eq('method', 'manual').eq('status', 'pending').limit(1);
  if (waiting?.length) return { error: 'عندك طلب مستني موافقة المدرس بالفعل.' };
  const amount = plan === 'term' ? termPrice(s) : Number(s.month_price);
  if (!(amount > 0)) return { error: 'المادة دي مجانية.' };
  const { error } = await ad.from('payments').insert({
    student_id: user.id, subject_id: s.id, plan, amount, method: 'manual', sender, receipt_path: receipt,
    special_reference: `BA-M-${crypto.randomUUID()}`,
  });
  if (error) return { error: 'ما اتبعتش، جرّب تاني.' };
  revalidatePath(`/subjects/${s.id}`);
  return { ok: 'وصل طلبك. أول ما المدرس يتأكد من التحويل، المادة هتتفتح لك لوحدها.' };
}

export async function createQuestion(_p, fd) {
  const { sb, user } = await requireStudent();
  const body = String(fd.get('body') || '').trim().slice(0, 3000);
  const image_path = String(fd.get('image_path') || '') || null;
  const subject_id = String(fd.get('subject_id') || '') || null;
  const want = ['text', 'voice', 'video'].includes(fd.get('want')) ? fd.get('want') : 'text';
  if (!body && !image_path) return { error: 'ارفع صورة السؤال أو اكتبه.' };
  if (image_path && !image_path.startsWith(user.id + '/')) return { error: 'الصورة مش مقبولة.' };
  const { error } = await sb.from('questions').insert({ student_id: user.id, body, image_path, subject_id, want });
  if (error) return { error: 'ما اتبعتش، جرّب تاني.' };
  revalidatePath('/ask');
  return { ok: 'وصل سؤالك. هيتردّ عليك هنا في نفس الصفحة.' };
}
