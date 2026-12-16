import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStaff } from '@/lib/auth';
import { endChat } from '@/app/actions/chat';
import ChatThread from '@/components/ChatThread';
import ChatComposer from '@/components/ChatComposer';
import AutoRefresh from '@/components/AutoRefresh';
import ConfirmButton from '@/components/Confirm';
import { cairo } from '@/lib/util';
import Avatar from '@/components/Avatar';
import { getT } from '@/lib/lang';
import { maskStudent } from '@/lib/mask';

export const dynamic = 'force-dynamic';

export default async function StaffChat({ params }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const { sb, profile } = await requireStaff();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  const viewOnly = profile.role === 'manager';
  // visible only if this team member may answer this subject (database rule)
  const { data: c } = await sb.from('chats').select('id, title, status, ended_at, created_at, subjects(name), student:profiles!chats_student_id_fkey(id, full_name, email, phone, avatar_path, student_code), ender:profiles!chats_ended_by_fkey(full_name)').eq('id', id).maybeSingle();
  if (!c) {
    // the science assistant: the chat was closed, answered by someone else, or his hours ended
    if (profile.role === 'assistant') {
      return (
        <div className="band"><div className="wrap">
          <div className="empty">
            <h3>{t('This chat is no longer with you', 'هذه المحادثة لم تعد معك')}</h3>
            <p className="mut">{t('It was closed, another team member is answering it, or your working hours ended.', 'تم إنهاؤها، أو يرد عليها عضو آخر من التيم، أو انتهت مواعيد عملك.')}</p>
            <Link className="btn" href="/staff/chats">{t('Student messages', 'رسائل الطلاب')}</Link>
          </div>
        </div></div>
      );
    }
    notFound();
  }
  c.student = maskStudent(c.student, profile, lang);
  // round 29: a chat the student opened from "Request to open this course" links to that request (read on its own, so the page works before the SQL file)
  const { data: rq } = profile.role === 'assistant' ? { data: null } : await sb.from('chats').select('request_id').eq('id', id).maybeSingle();
  const [{ data: msgs }, { data: canPost }] = await Promise.all([
    sb.from('chat_messages').select('id, kind, body, duration_sec, from_staff, sender_id, sender_name, created_at').eq('chat_id', id).order('created_at').limit(500),
    sb.rpc('can_post_chat', { p_chat: id }),
  ]);
  // the admin and the admin team see who really answered (photo and name) and how fast
  let staff = null, waits = [];
  if (boss) {
    const ids = [...new Set((msgs || []).filter((m) => m.from_staff && m.sender_id).map((m) => m.sender_id))];
    const [{ data: ppl }, { data: w }] = await Promise.all([
      ids.length ? sb.from('profiles').select('id, full_name, avatar_path, role').in('id', ids) : { data: [] },
      sb.from('chat_waits').select('asked_at, response_sec, late, unanswered').eq('chat_id', id).order('asked_at'),
    ]);
    staff = Object.fromEntries((ppl || []).map((p) => [p.id, p]));
    waits = w || [];
  }
  const secs = (s) => (s == null ? '' : s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
  return (
    <div className="band">
      <Link className="back" href="/staff/chats" style={{ color: 'var(--mut)', display: 'block', maxWidth: 760, margin: '0 auto 8px' }}>{t('‹ Student chats', '‹ محادثات الطلاب')}</Link>
      <div className="chatwin">
        <div className="chathead">
          <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Avatar id={c.student?.id} path={c.student?.avatar_path} name={c.student?.full_name} size={44} />
            <span>
              <h2>{c.student?.full_name || t('Student', 'طالب')}</h2>
              <span className="small" style={{ opacity: 0.85 }}>{[c.title, c.subjects?.name, c.student?.email].filter(Boolean).join(' · ')}</span>
              {rq?.request_id && <Link className="small" href={`/staff/requests/${rq.request_id}`} style={{ display: 'block', color: '#ffd166' }}>🔑 {t('Open the course request', 'افتح طلب فتح الكورس')}</Link>}
            </span>
          </span>
          {c.status === 'open' && !viewOnly ? (
            <form action={endChat}>
              <input type="hidden" name="chat_id" value={c.id} />
              <ConfirmButton className="btn sm" msg={t('Close this session? The student will keep the history but cannot write here again.', 'إنهاء هذه الجلسة؟ سيحتفظ الطالب بالسجل لكنه لن يستطيع الكتابة هنا مرة أخرى.')}>{t('Close session', 'إنهاء الجلسة')}</ConfirmButton>
            </form>
          ) : c.status === 'open' ? <span className="tag ok">{t('Open', 'مفتوح')}</span> : <span className="tag">{t('Closed', 'مغلق')}</span>}
        </div>
        {boss && waits.length > 0 && (
          <div className="waits small">
            {waits.map((w, i) => (
              <span key={i} className={`tag ${w.unanswered ? 'bad' : w.late ? 'or' : w.response_sec != null ? 'ok' : ''}`}>
                {t('Question', 'سؤال')} {i + 1}: {w.unanswered ? t('no reply', 'بدون رد') : w.response_sec != null ? `${t('answered in', 'تم الرد خلال')} ${secs(w.response_sec)}${w.late ? t(' (late)', ' (متأخر)') : ''}` : `${t('waiting since', 'ينتظر منذ')} ${cairo(w.asked_at, lang)}`}
              </span>
            ))}
          </div>
        )}
        <ChatThread lang={lang} messages={msgs || []} side="team" student={c.student} staff={staff} />
        {c.status !== 'open' ? (
          <div className="endnote">{t('Session closed', 'تم إنهاء الجلسة')}{c.ender?.full_name ? ` ${t('by', 'بواسطة')} ${c.ender.full_name}` : ''}{c.ended_at ? ` · ${cairo(c.ended_at, lang)}` : ''}.</div>
        ) : canPost === true ? <ChatComposer chatId={c.id} lang={lang} /> : (
          <div className="endnote">{viewOnly ? t('View only. Replies come from the science team.', 'للاطلاع فقط. الرد من الفريق العلمي.') : t('You cannot reply in this chat.', 'لا يمكنك الرد في هذه المحادثة.')}</div>
        )}
      </div>
      {c.status === 'open' && <AutoRefresh seconds={10} />}
    </div>
  );
}
