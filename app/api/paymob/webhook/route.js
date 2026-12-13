import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { verifyPaymobHmac } from '@/lib/paymob';

// Paymob calls this after every payment ("Transaction processed callback").
// Nothing is trusted until the HMAC signature matches.
export async function POST(request) {
  const hmac = new URL(request.url).searchParams.get('hmac');
  const body = await request.json().catch(() => null);
  const obj = body?.obj;
  if (!obj || !verifyPaymobHmac(obj, hmac)) return NextResponse.json({ ok: false }, { status: 401 });

  const ad = supabaseAdmin();
  const ref = obj.order?.merchant_order_id;
  let q = ad.from('payments').select('*');
  q = ref ? q.eq('special_reference', ref) : q.eq('paymob_order_id', String(obj.order?.id));
  const { data: pay } = await q.maybeSingle();
  if (!pay) return NextResponse.json({ ok: true, note: 'unknown order' });
  if (pay.status === 'paid') return NextResponse.json({ ok: true, note: 'already done' });

  const paid = obj.success === true && obj.pending === false && obj.is_voided !== true && obj.is_refunded !== true
    && Number(obj.amount_cents) === Math.round(Number(pay.amount) * 100);
  if (!paid) {
    if (obj.pending !== true) await ad.from('payments').update({ status: 'failed', raw: obj, paymob_transaction_id: String(obj.id) }).eq('id', pay.id).eq('status', 'pending');
    return NextResponse.json({ ok: true });
  }

  // mark paid only once (protects against Paymob sending the same callback twice)
  const { data: marked } = await ad.from('payments')
    .update({ status: 'paid', raw: obj, paymob_transaction_id: String(obj.id) })
    .eq('id', pay.id).eq('status', 'pending').select('id');
  if (!marked?.length) return NextResponse.json({ ok: true, note: 'already done' });

  const { data: subj } = await ad.from('subjects').select('term_months').eq('id', pay.subject_id).single();
  const months = pay.plan === 'term' ? (subj?.term_months || 4) : 1;
  // a renewal starts when the current subscription ends
  const { data: last } = await ad.from('subscriptions').select('ends_at').eq('student_id', pay.student_id)
    .eq('subject_id', pay.subject_id).order('ends_at', { ascending: false }).limit(1);
  const now = new Date();
  const start = last?.[0] && new Date(last[0].ends_at) > now ? new Date(last[0].ends_at) : now;
  const end = new Date(start); end.setMonth(end.getMonth() + months);
  await ad.from('subscriptions').insert({
    student_id: pay.student_id, subject_id: pay.subject_id, plan: pay.plan,
    starts_at: start.toISOString(), ends_at: end.toISOString(), payment_id: pay.id,
  });
  return NextResponse.json({ ok: true });
}
