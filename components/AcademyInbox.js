import Link from 'next/link';
import AutoRefresh from '@/components/AutoRefresh';

const when = (d, lang) => new Date(d).toLocaleString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });

// Messages from the academy (sent by the admin or the admin team), newest at the bottom, like a chat.
// Read only: nobody replies here. Opening the page marks them as read; a message sent to everyone is deleted
// 24 hours after it was read.
export default async function AcademyInbox({ sb, lang, t, back, endnote }) {
  const { data } = await sb.rpc('my_academy_messages');
  const msgs = (Array.isArray(data) ? data : [])
    .map((m) => ({ ...m, fresh: !m.read_at }))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .slice(-200);
  if (msgs.some((m) => m.fresh)) await sb.rpc('read_academy_messages');
  const vanishing = msgs.some((m) => m.vanish);
  return (
    <div className="band">
      {back && <Link className="back" href={back.href} style={{ color: 'var(--mut)', display: 'block', maxWidth: 820, margin: '0 auto 8px' }}>{back.label}</Link>}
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
                <time>{when(m.created_at, lang)}{m.vanish ? ` · ${t('deleted 24h after reading', 'تُحذف بعد 24 ساعة من قراءتها')}` : ''}</time>
              </div>
            </div>
          ))}
        </div>
        <div className="endnote">
          {t('These messages are read only.', 'هذه الرسائل للقراءة فقط.')}
          {vanishing ? ` ${t('Messages to everyone are deleted 24 hours after you read them.', 'رسائل الجميع تُحذف بعد 24 ساعة من قراءتها.')}` : ''}
          {endnote ? <> {endnote}</> : null}
        </div>
      </div>
      <AutoRefresh seconds={30} />
    </div>
  );
}
