import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import AutoRefresh from '@/components/AutoRefresh';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Academy' };

const when = (d, lang) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

// Messages from the academy to this student (sent by the admin or the admin team), newest at the bottom, like a chat.
// Opening the page marks them as read.
export default async function AcademyInbox() {
  const { sb, user, profile } = await requireStudent();
  const { lang, t } = await getT();
  if (profile.role !== 'student') return <div className="band"><div className="wrap"><p className="panel">{t('This page is for students.', 'هذه الصفحة للطلاب.')}</p></div></div>;
  const { data: rows } = await sb.from('academy_inbox').select('read_at, academy_messages(id, body, created_at)').eq('student_id', user.id).limit(500);
  const msgs = (rows || []).filter((r) => r.academy_messages)
    .map((r) => ({ ...r.academy_messages, fresh: !r.read_at }))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .slice(-200);
  if (msgs.some((m) => m.fresh)) await sb.rpc('read_academy_messages');
  return (
    <div className="band">
      <Link className="back" href="/ask" style={{ color: 'var(--mut)', display: 'block', maxWidth: 820, margin: '0 auto 8px' }}>{t('‹ Messages', '‹ الرسائل')}</Link>
      <div className="chatwin">
        <div className="chathead">
          <span className="chhead"><img src="/icons/icon-192.png" alt="" width="40" height="40" className="chlogo" />
            <span><h2>BoUdy Academy</h2><span className="small" style={{ opacity: 0.8 }}>{t('Messages from the academy', 'رسائل من الأكاديمية')}</span></span>
          </span>
        </div>
        <div className="msgs">
          {!msgs.length && <p className="mut small" style={{ textAlign: 'center', margin: 'auto' }}>{t('No messages from the academy yet.', 'لا توجد رسائل من الأكاديمية بعد.')}</p>}
          {msgs.map((m) => (
            <div className="bubrow" key={m.id}>
              <img className="av" src="/icons/icon-192.png" alt="" style={{ width: 32, height: 32 }} />
              <div className={`bub them team acad ${m.fresh ? 'fresh' : ''}`}>
                <span className="who">BoUdy Academy{m.fresh ? <em className="newdot">{t('New', 'جديد')}</em> : null}</span>
                <div className="txt" dir="auto">{m.body}</div>
                <time>{when(m.created_at, lang)}</time>
              </div>
            </div>
          ))}
        </div>
        <div className="endnote">{t('Questions about a lecture? ', 'عندك سؤال في محاضرة؟ ')}<Link href="/ask">{t('Start a chat with the team', 'ابدأ محادثة مع الفريق')}</Link></div>
      </div>
      <AutoRefresh seconds={30} />
    </div>
  );
}
