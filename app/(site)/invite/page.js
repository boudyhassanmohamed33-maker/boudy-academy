import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { siteUrl } from '@/lib/site';
import ShareLink from '@/components/ShareLink';
import Avatar from '@/components/Avatar';
import { signMany } from '@/lib/media';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Invite a friend' };

// «ادعُ صاحبك»: every student has a link with their code. A friend who signs up with it earns the inviter streaks
// (once per friend) the moment the friend's first course is opened (round 31: a database trigger; the call here only catches up).
export default async function Invite() {
  const { sb, profile } = await requireStudent();
  const { t } = await getT();
  await sb.rpc('invite_settle');
  const [{ data: mine0 }, { data: board0 }] = await Promise.all([sb.rpc('my_invites'), sb.rpc('invite_board')]);
  const mine = mine0 && typeof mine0 === 'object' ? mine0 : null;
  const board = Array.isArray(board0) ? board0 : [];
  const pics = await signMany('avatars', board.map((b) => b.avatar), 3600);
  const back = <Link className="back" href="/dashboard" style={{ color: 'var(--mut)' }}>{t('‹ Home', '‹ الرئيسية')}</Link>;
  if (!mine) return <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>{back}<h2>{t('Invite a friend', 'ادعُ صاحبك')}</h2><p className="panel mut">{t('This section is not ready yet.', 'هذا القسم غير جاهز بعد.')}</p></div></div>;
  if (mine.on === false) return <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>{back}<h2>{t('Invite a friend', 'ادعُ صاحبك')}</h2><p className="panel mut">{t('Invitations are closed for now.', 'الدعوات متوقفة حاليًا.')}</p></div></div>;
  const code = mine.code || profile?.student_code || '';
  const url = `${siteUrl()}/?ref=${encodeURIComponent(code)}`;
  const per = Number(mine.per) || 0;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>
      {back}
      <h2>{t('Invite a friend', 'ادعُ صاحبك')} 🤝</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t(`Send your link to a friend. When your friend signs up with it and their first course is opened, you get ${per} 🔥 streaks automatically, once for each friend. Signing up alone does not count.`, `ابعت رابطك لصاحبك. لما يسجّل بيه ويتفتح له أول كورس، تاخد ${per} 🔥 استريك تلقائيًا، مرة واحدة عن كل صاحب. التسجيل لوحده مش بيتحسب.`)}</p>
      <div className="panel">
        <h3 style={{ marginTop: 0 }}>{t('Your link', 'رابطك')}</h3>
        <ShareLink url={url} text={t('Join me at BoUdy Academy:', 'تعالى ذاكر معايا في أكاديمية BoUdy:')} />
        <p className="small mut" style={{ marginBottom: 0 }}>{t('Your code', 'كودك')}: <code dir="ltr">{code}</code> · {t('the link is kept for 30 days on your friend\'s phone, so they can sign up later.', 'الرابط يُحفظ 30 يومًا على موبايل صاحبك، فيقدر يسجّل بعدين.')}</p>
      </div>
      <div className="funstats">
        <div><b>{Number(mine.signed) || 0}</b><span>{t('Friends who signed up', 'أصحاب سجّلوا')}</span></div>
        <div><b>{Number(mine.joined) || 0}</b><span>{t('Joined a course', 'اشتركوا في كورس')}</span></div>
        <div><b>🔥 {Number(mine.streaks) || 0}</b><span>{t('Streaks earned', 'استريكات كسبتها')}</span></div>
      </div>
      <h3>{t('Top inviters', 'أكثر من دعا أصحابه')}</h3>
      {!board.length ? <p className="panel mut">{t('No one yet. Be the first!', 'لا أحد بعد. كن الأول!')}</p> : (
        <ol className="panel invboard">
          {board.map((b, i) => (
            <li key={i} className={b.me ? 'me' : ''}>
              {b.avatar && pics[b.avatar] ? <img className="av" src={pics[b.avatar]} alt="" style={{ width: 32, height: 32 }} /> : <Avatar name={b.name} size={32} />}
              <span dir="auto">{b.name || '—'}</span>
              <b>{Number(b.joined) || 0}</b>
            </li>
          ))}
        </ol>
      )}
    </div></div>
  );
}
