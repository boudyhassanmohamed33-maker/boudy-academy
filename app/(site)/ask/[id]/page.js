import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import ChatThread from '@/components/ChatThread';
import ChatComposer from '@/components/ChatComposer';
import AutoRefresh from '@/components/AutoRefresh';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'الشات' };

export default async function StudentChat({ params }) {
  const { id } = await params;
  const { sb, user } = await requireStudent();
  const { data: c } = await sb.from('chats').select('id, title, status, student_id, subject_id, subjects(name)').eq('id', id).maybeSingle();
  if (!c || c.student_id !== user.id) notFound();
  const [{ data: msgs }, { data: canPost }] = await Promise.all([
    sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
  ]);
  return (
    <div className="band">
      <Link className="back" href="/ask" style={{ color: 'var(--mut)', display: 'block', maxWidth: 760, margin: '0 auto 8px' }}>‹ شاتاتك</Link>
      <div className="chatwin">
        <div className="chathead">
          <span><h2>{c.title}</h2><span className="small" style={{ opacity: 0.8 }}>{c.subjects?.name}</span></span>
          {c.status !== 'open' && <span className="tag">الجلسة انتهت</span>}
        </div>
        <ChatThread messages={msgs || []} side="student" />
        {c.status !== 'open' ? (
          <div className="endnote">الجلسة دي انتهت. لو عندك سؤال تاني <Link href={`/ask?s=${c.subject_id}`}>افتح شات جديد</Link>.</div>
        ) : canPost === true ? <ChatComposer chatId={c.id} /> : (
          <div className="endnote">المادة دي مقفولة عليك دلوقتي، فمش هتقدر تبعت. الرسايل القديمة موجودة.</div>
        )}
      </div>
      {c.status === 'open' && <AutoRefresh seconds={10} />}
    </div>
  );
}
