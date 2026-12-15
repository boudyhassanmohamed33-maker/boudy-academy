import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import ActForm from '@/components/ActForm';
import { createDuel, acceptDuel, declineDuel } from '@/app/actions/duels';
import { signMany } from '@/lib/media';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Duels' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CourseDuels({ params }) {
  const { subject } = await params;
  if (!UUID.test(subject)) notFound();
  const { sb, profile } = await requireStudent();
  const { lang, t } = await getT();
  const { data: s } = await sb.from('subjects').select('id, name').eq('id', subject).maybeSingle();
  if (!s) notFound();
  const student = profile.role === 'student';
  const [{ data: mine0 }, { data: wall0 }, { data: ladder0 }] = await Promise.all([
    student ? sb.rpc('duel_mine', { p_subject: subject }) : { data: [] },
    sb.rpc('duel_wall', { p_subject: subject }),
    sb.rpc('duel_ladder', { p_subject: subject }),
  ]);
  const mine = Array.isArray(mine0) ? mine0 : [];
  const wall = Array.isArray(wall0) ? wall0 : [];
  const ladder = Array.isArray(ladder0) ? ladder0 : [];
  const pics = await signMany('avatars', ladder.map((r) => r.avatar), 3600);
  const statusOf = (d) => {
    if (d.status === 'done') return d.won ? <span className="tag ok">{t('You won', 'فزت')} 🏆</span> : d.their_score === d.my_score ? <span className="tag">{t('Draw', 'تعادل')}</span> : <span className="tag bad">{t('You lost', 'خسرت')}</span>;
    if (d.status === 'declined') return <span className="tag">{t('Declined', 'مرفوض')}</span>;
    if (d.status === 'expired') return <span className="tag">{t('No one took it', 'لم يقبله أحد')}</span>;
    if (d.can_take) return <span className="tag or">{t('Waiting for you', 'في انتظارك')}</span>;
    if (d.my_done && !d.their_done) return <span className="tag or">{t('You finished. Waiting for the other side…', 'أنهيت. في انتظار الطرف الآخر…')}</span>;
    if (d.status === 'open') return <span className="tag">{d.other_name ? t('Not accepted yet', 'لم يُقبل بعد') : t('Open to the course', 'مفتوح للكورس')}</span>;
    return <span className="tag or">{t('Live', 'جارٍ')}</span>;
  };
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <Link className="back" href="/duels" style={{ color: 'var(--mut)' }}>{t('‹ Duels', '‹ التحديات')}</Link>
      <h2><span dir="auto">{s.name}</span> · {t('Duels', 'التحديات')} ⚔️</h2>
      {student && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('New duel', 'تحدٍّ جديد')}</h3>
          <ActForm action={createDuel} submit={t('Start the duel', 'ابدأ التحدي')}>
            <input type="hidden" name="subject" value={subject} />
            <label className="f">{t('Classmate\'s code (leave empty for an open challenge)', 'كود زميلك (اتركه فارغًا لتحدٍّ مفتوح لكل الكورس)')}<input name="code" maxLength={16} dir="ltr" placeholder="AB12CD" style={{ maxWidth: 220, textTransform: 'uppercase' }} /></label>
            <p className="small mut" style={{ margin: 0 }}>{t('You play your part now. Your classmate has 24 hours to accept and play. Your code is', 'ستلعب دورك الآن، وأمام زميلك 24 ساعة ليقبل ويلعب. كودك هو')} <code dir="ltr">{profile.student_code}</code>.</p>
          </ActForm>
        </div>
      )}
      {student && (
        <>
          <h3>{t('My duels', 'تحدياتي')}</h3>
          {!mine.length ? <p className="panel mut">{t('No duels yet. Start one!', 'لا توجد تحديات بعد. ابدأ واحدًا!')}</p> : (
            <div className="stack">
              {mine.map((d) => (
                <div key={d.id} className="panel duelrow">
                  <div>
                    <b>{d.other_name ? <span dir="auto">{t('vs', 'ضد')} {d.other_name}</span> : t('Open challenge', 'تحدٍّ مفتوح')}</b> {statusOf(d)}
                    <div className="small mut">
                      {d.status === 'done' ? <>{t('You', 'أنت')} <b dir="ltr">{d.my_score}</b> ({d.my_right}/{d.total}) · {d.other_name || ''} <b dir="ltr">{d.their_score}</b> ({d.their_right}/{d.total})</>
                        : <>{d.total} {t('questions', 'أسئلة')} · {t('ends', 'ينتهي')} {cairo(d.expires_at, lang)}</>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {d.can_take ? (
                      <>
                        <form action={acceptDuel}><input type="hidden" name="id" value={d.id} /><button className="btn sm">{t('Accept and play', 'اقبل والعب')}</button></form>
                        {d.other_name && <form action={declineDuel}><input type="hidden" name="id" value={d.id} /><button className="btn sm ghost">{t('Decline', 'رفض')}</button></form>}
                      </>
                    ) : (d.status === 'open' || d.status === 'live') && !d.my_done ? (
                      <Link className="btn sm" href={`/duels/play/${d.id}`}>{t('Play my part', 'العب دورك')}</Link>
                    ) : null}
                    {d.status === 'open' && d.mine && <form action={declineDuel}><input type="hidden" name="id" value={d.id} /><button className="btn sm ghost">{t('Cancel', 'إلغاء')}</button></form>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <div className="row2" style={{ marginTop: 14 }}>
        <div>
          <h3>{t('Win ladder', 'ترتيب الفائزين')}</h3>
          {!ladder.length ? <p className="panel mut">{t('No finished duels yet.', 'لا توجد تحديات منتهية بعد.')}</p> : (
            <ol className="panel invboard">
              {ladder.map((r, i) => (
                <li key={i} className={r.me ? 'me' : ''}>
                  {r.avatar && pics[r.avatar] ? <img className="av" src={pics[r.avatar]} alt="" style={{ width: 30, height: 30 }} /> : <Avatar name={r.name} size={30} />}
                  <span dir="auto">{r.name}</span><b>{Number(r.wins) || 0}</b><small className="mut">/{Number(r.played) || 0}</small>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div>
          <h3>{t('Duel wall', 'لوحة التحديات')}</h3>
          {!wall.length ? <p className="panel mut">{t('The results show here.', 'تظهر النتائج هنا.')}</p> : (
            <div className="panel duelwall">
              {wall.map((w, i) => (
                <p key={i} style={{ margin: '4px 0' }}>
                  <b dir="auto" className={w.winner === 'a' ? 'win' : ''}>{w.a_name}</b> <span dir="ltr">{w.a_score} : {w.b_score}</span> <b dir="auto" className={w.winner === 'b' ? 'win' : ''}>{w.b_name}</b>
                  {w.winner ? ' 🏆' : ''}
                </p>
              ))}
            </div>
          )}
        </div>
      </div>
    </div></div>
  );
}
