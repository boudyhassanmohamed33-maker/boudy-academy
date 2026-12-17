import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import ChatThread from '@/components/ChatThread';
import ChatComposer from '@/components/ChatComposer';
import AutoRefresh from '@/components/AutoRefresh';
import { getT } from '@/lib/lang';
import InstaPayBox from '@/components/InstaPayBox';
import { firstInstaPay } from '@/lib/support';
import { priceNow, afterPromo, promoFor } from '@/components/PriceTag';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Chat' };

export default async function StudentChat({ params }) {
  const { id } = await params;
  const { sb, user, profile } = await requireStudent();
  const { data: c } = await sb.from('chats').select('id, title, status, student_id, subject_id, purpose, request_id, subjects(name)').eq('id', id).maybeSingle();
  if (!c || c.student_id !== user.id) notFound();
  const { lang, t } = await getT();
  // round 31: in a "Request to open this course" chat the team answers as «فريق BoUdy» only. The database gives the
  // student those replies only through request_chat_messages, with no member's name or account.
  const kind = c;
  const teamOnly = c.purpose === 'open_request';
  const [{ data: msgs0 }, { data: canPost }] = await Promise.all([
    teamOnly ? sb.rpc('request_chat_messages', { p_chat: id })
      : sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
    sb.rpc('seen_chat', { p_chat: id }),
  ]);
  const msgs = teamOnly ? (Array.isArray(msgs0) ? msgs0 : []).map((m) => (m.from_staff ? { ...m, sender_name: '' } : m)) : msgs0;
  // round 31: in an open request chat, the InstaPay link with the course's price (after the student's promo code, if any)
  let pay = null;
  if (teamOnly && c.status === 'open' && c.subject_id) {
    const [insta, { data: subj }, { data: promos }, { data: req }] = await Promise.all([
      firstInstaPay(sb).catch(() => null),
      sb.from('subjects').select('id, month_price, discount_on, discount_price').eq('id', c.subject_id).maybeSingle(),
      sb.rpc('my_promos'),
      kind?.request_id ? sb.from('access_requests').select('status').eq('id', kind.request_id).maybeSingle() : { data: null },
    ]);
    // only while the request still waits (not once the course was opened or the request declined)
    const waiting = !req || ['new', 'contacted'].includes(req.status);
    if (waiting && insta && subj && Number(subj.month_price) > 0) {
      const after = afterPromo(subj, promoFor(promos, subj.id));
      pay = { ...insta, amount: after !== null ? after : priceNow(subj) };
    }
  }
  return (
    <div className="band">
      <Link className="back" href="/ask" style={{ color: 'var(--mut)', display: 'block', maxWidth: 820, margin: '0 auto 8px' }}>{t('‹ Messages', '‹ الرسائل')}</Link>
      <div className="chatwin">
        <div className="chathead">
          <span><h2>{c.title}</h2><span className="small" style={{ opacity: 0.8 }}>{c.subjects?.name}</span></span>
          {c.status !== 'open' && <span className="tag">{t('Closed', 'مغلقة')}</span>}
        </div>
        {pay && <div style={{ padding: '0 12px' }}><InstaPayBox target={pay.target} amount={pay.amount} compact /></div>}
        <ChatThread lang={lang} messages={msgs || []} side="student" student={profile} />
        {c.status !== 'open' ? (
          <div className="endnote">{t('This session has been closed.', 'تم إغلاق هذه المحادثة.')} <Link href={`/ask?s=${c.subject_id}`}>{t('Start a new chat', 'ابدأ محادثة جديدة')}</Link></div>
        ) : canPost === true ? <ChatComposer lang={lang} chatId={c.id} /> : (
          <div className="endnote">{t('This course is currently locked on your account, so new messages cannot be sent.', 'هذا الكورس مغلق حاليًا على حسابك، لذلك لا يمكن إرسال رسائل جديدة.')}</div>
        )}
      </div>
      {c.status === 'open' && <AutoRefresh seconds={10} />}
    </div>
  );
}
