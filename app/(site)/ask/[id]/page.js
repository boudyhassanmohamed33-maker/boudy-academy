import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import ChatThread from '@/components/ChatThread';
import ChatComposer from '@/components/ChatComposer';
import AutoRefresh from '@/components/AutoRefresh';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Chat' };

export default async function StudentChat({ params }) {
  const { id } = await params;
  const { sb, user, profile } = await requireStudent();
  const { data: c } = await sb.from('chats').select('id, title, status, student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
  if (!c || c.student_id !== user.id) notFound();
  const { lang, t } = await getT();
  const [{ data: msgs }, { data: canPost }] = await Promise.all([
    sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
    sb.rpc('seen_chat', { p_chat: id }),
  ]);
  return (
    <div className="band">
      <Link className="back" href="/ask" style={{ color: 'var(--mut)', display: 'block', maxWidth: 820, margin: '0 auto 8px' }}>{t('‹ Messages', '‹ الرسائل')}</Link>
      <div className="chatwin">
        <div className="chathead">
          <span><h2>{c.title}</h2><span className="small" style={{ opacity: 0.8 }}>{c.subjects?.name}</span></span>
          {c.status !== 'open' && <span className="tag">{t('Closed', 'مغلقة')}</span>}
        </div>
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
