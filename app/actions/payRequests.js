'use server';
import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { getMe, requireAdmin } from '@/lib/auth';
import { pushTo } from '@/lib/push';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (fd, k, max = 300) => String(fd.get(k) ?? '').trim().slice(0, max);
const num = (fd, k) => {
  const raw = str(fd, k, 14).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^\d.]/g, '');
  const n = Math.round(Number(raw) * 100) / 100;
  return raw && Number.isFinite(n) ? n : null;
};
const refresh = () => { revalidatePath('/staff/pay-requests'); revalidatePath('/staff'); revalidatePath('/staff/pay'); revalidatePath('/staff/tasks'); };

// The admin team asks the admin for a bonus or a deduction for one team member, with the reason.
// Nothing reaches the member's pay until the admin approves it.
export async function askPayChange(_p, fd) {
  const { sb, profile } = await getMe();
  const { t } = await getT();
  if (!profile || profile.blocked || profile.role !== 'manager') return { error: t('Not allowed.', 'غير مسموح.') };
  const staff = str(fd, 'staff_id', 60);
  const kind = fd.get('kind') === 'deduction' ? 'deduction' : 'bonus';
  const amount = num(fd, 'amount');
  const reason = str(fd, 'reason', 300);
  if (!UUID.test(staff)) return { error: t('Choose the team member.', 'اختر عضو الفريق.') };
  if (!amount || amount <= 0 || amount > 100000) return { error: t('Write an amount above 0.', 'اكتب مبلغًا أكبر من صفر.') };
  if (reason.length < 3) return { error: t('Write the reason.', 'اكتب السبب.') };
  const { data: id, error } = await sb.rpc('request_pay_change', { p_staff: staff, p_kind: kind, p_amount: amount, p_reason: reason });
  if (error) {
    const m = String(error.message || '');
    if (m.includes('not a member')) return { error: t('You can ask only about the scientific team and the admin team, not about yourself.', 'يمكنك الطلب لأعضاء التيم العلمي والتيم الإداري فقط، وليس لنفسك.') };
    if (m.includes('too many')) return { error: t('You have many requests waiting. Wait for the admin to decide some first.', 'لديك طلبات كثيرة في الانتظار. انتظر قرار المدير في بعضها أولًا.') };
    return { error: t('Could not send the request.', 'تعذر إرسال الطلب.') };
  }
  after(async () => {
    const ad = supabaseAdmin();
    const [{ data: boss }, { data: to }] = await Promise.all([
      ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
      ad.from('profiles').select('full_name, email').eq('id', staff).maybeSingle(),
    ]);
    const what = kind === 'bonus' ? 'طلب بونص' : 'طلب خصم';
    await pushTo((boss || []).map((b) => b.id), {
      title: `${what} · ${kind === 'bonus' ? 'Bonus request' : 'Deduction request'}`,
      body: `${profile.full_name || ''}: ${amount} ج.م · ${to?.full_name || to?.email || ''} · ${reason}`.slice(0, 160),
      url: '/staff/pay-requests', tag: `payreq-${id}`,
    });
  });
  refresh();
  return { ok: t('Sent to the admin. Nothing changes until the admin approves it.', 'تم الإرسال إلى المدير، ولا يتغير شيء حتى يوافق عليه.'), reset: true };
}

export async function withdrawPayRequest(fd) {
  const { sb, profile } = await getMe();
  if (!profile || profile.role !== 'manager') return;
  const id = str(fd, 'id', 60);
  if (!UUID.test(id)) return;
  await sb.rpc('withdraw_pay_request', { p_id: id });
  refresh();
}

// The admin approves (the amount can be changed first) or declines with an optional note.
export async function decidePayRequest(_p, fd) {
  const { sb } = await requireAdmin();
  const { t } = await getT();
  const id = str(fd, 'id', 60);
  const ok = fd.get('ok') === '1';
  const note = str(fd, 'note', 500);
  if (!UUID.test(id)) return { error: t('Unknown request.', 'طلب غير معروف.') };
  const amount = ok ? num(fd, 'amount') : null;
  if (ok && (!amount || amount <= 0 || amount > 100000)) return { error: t('Write an amount above 0.', 'اكتب مبلغًا أكبر من صفر.') };
  const { data: rq } = await sb.from('pay_requests').select('staff_id, kind, requested_by').eq('id', id).maybeSingle();
  const { error } = await sb.rpc('decide_pay_request', { p_id: id, p_ok: ok, p_amount: amount, p_note: note || null });
  if (error) return { error: String(error.message || '').includes('already') ? t('This request was already decided.', 'تم البت في هذا الطلب بالفعل.') : t('Could not save.', 'تعذر الحفظ.') };
  if (rq) after(async () => {
    // the person who asked learns the decision (no amount); on approval the member learns of the bonus or deduction
    await pushTo([rq.requested_by], { title: ok ? 'تمت الموافقة على طلبك · Request approved' : 'تم رفض طلبك · Request declined', body: note.slice(0, 140) || (ok ? 'تمت الموافقة' : 'تم الرفض'), url: '/staff/pay-requests', tag: `payreq-${id}` });
    if (ok) await pushTo([rq.staff_id], { title: rq.kind === 'bonus' ? 'مكافأة جديدة · New bonus' : 'خصم جديد · New deduction', body: `${amount} ج.م`, url: '/staff/tasks', tag: `payreq-m-${id}` });
  });
  refresh();
  return { ok: ok ? t('Approved and added to the member’s pay.', 'تمت الموافقة وأُضيف إلى مستحقات العضو.') : t('Declined.', 'تم الرفض.') };
}
