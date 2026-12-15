import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import QuestPlay from '@/components/quest/QuestPlay';
import QuestPassCard from '@/components/quest/QuestPassCard';
import { signMany } from '@/lib/media';
import { firstWhatsApp, waLink } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Quest' };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

// where the student sends the transfer screenshot: the admin's link or number, or the first support WhatsApp number
function proofOf(v, wa) {
  const s = String(v || '').trim();
  if (/^https:\/\/[^\s]+$/i.test(s)) return { href: s, text: s };
  if (s && /^[+\d][\d\s-]{6,}$/.test(s)) return { href: waLink(s), text: s };
  if (s) return { href: null, text: s };
  return wa ? { href: waLink(wa), text: wa } : null;
}

// BoUdy Quest for the student: pick a world (the academy, or a course with questions), play, and see the ranking.
export default async function Quest({ searchParams }) {
  const { sb } = await requireStudent();
  const { t } = await getT();
  const sp = await searchParams;
  const [{ data: worlds0 }, { data: fs }] = await Promise.all([
    sb.rpc('quest_worlds'),
    sb.from('fun_settings').select('quest_prize, quest_prize_until, quest_points, quest_pass_on, quest_pass_price, quest_pass_wallet, quest_pass_proof').eq('id', true).maybeSingle(),
  ]);
  const worlds = Array.isArray(worlds0) ? worlds0 : [];
  const head = (
    <>
      <Link className="back" href="/dashboard" style={{ color: 'var(--mut)' }}>{t('‹ Home', '‹ الرئيسية')}</Link>
      <h2>{t('BoUdy Quest', 'تحدّي BoUdy')} <span className="small mut" style={{ fontWeight: 400 }}>{t('Play and learn', 'العب وتعلّم')}</span></h2>
    </>
  );
  if (!worlds.length) {
    return <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>{head}<p className="panel mut">{t('The game is not open for your track right now.', 'اللعبة غير متاحة لمسارك حاليًا.')}</p></div></div>;
  }
  const want = worldOf(sp?.w);
  const cur = worlds.find((w) => w.world === want) || worlds[0];
  const mode = cur.mode || 'play';
  const pass = cur.pass || null;
  const [{ data: board0 }, { data: win }] = await Promise.all([
    sb.rpc('quest_board', { p_world: cur.world }),
    sb.from('quest_winners').select('id, code, avatar_path, prize, score').eq('world', cur.world).eq('shown', true).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const board = Array.isArray(board0) ? board0 : [];
  const pics = await signMany('avatars', [...board.map((r) => r.avatar), win?.avatar_path], 900);
  const hasRival = board.some((r) => r.rival);
  const prize = fs?.quest_prize && (!fs.quest_prize_until || String(fs.quest_prize_until) >= today()) ? fs : null;
  const pts = Number(fs?.quest_points) || 0;
  const nameOf = (w) => (w.world === ACADEMY ? t('BoUdy Academy', 'أكاديمية BoUdy') : w.name);
  const outsider = pass !== 'course' && mode !== 'play';
  const passOn = !!fs?.quest_pass_on;
  const proof = passOn && outsider ? proofOf(fs.quest_pass_proof, await firstWhatsApp(sb)) : null;
  const passCard = passOn && outsider ? (
    <QuestPassCard price={Number(fs.quest_pass_price) || 0} wallet={fs.quest_pass_wallet || ''} proof={proof} pending={pass === 'pending'} />
  ) : null;
  const initials = (s) => String(s || '?').replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || '?';
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      {head}
      {win && (
        <div className="qwinner" role="note">
          {win.avatar_path && pics[win.avatar_path] ? <img src={pics[win.avatar_path]} alt="" className="qav" /> : <span className="qav ini" aria-hidden="true">🏆</span>}
          <div>
            <b>🏆 {t('Winner', 'الفائز')}: <code dir="ltr">{win.code || '—'}</code></b>
            <div className="small"><span dir="ltr">{win.score}</span> {t('points', 'نقطة')}{win.prize ? <> · <span dir="auto">{win.prize}</span></> : null}</div>
          </div>
        </div>
      )}
      {prize && (
        <div className="qprize" role="note">
          <span aria-hidden="true">🏆</span>
          <div>
            <b dir="auto">{prize.quest_prize}</b>
            <p className="small" style={{ margin: '2px 0 0' }}>
              {t('For the enrolled student with the highest score in the ranking below.', 'للطالب المشترك صاحب أعلى نتيجة في الترتيب بالأسفل.')}
              {prize.quest_prize_until ? <> {t('Until', 'حتى')} <span dir="ltr">{String(prize.quest_prize_until)}</span>.</> : null}
            </p>
          </div>
        </div>
      )}
      {worlds.length > 1 && (
        <nav className="qworlds" aria-label={t('Game worlds', 'عوالم اللعبة')}>
          {worlds.map((w) => (
            <Link key={w.world} href={`/quest?w=${worldParam(w.world)}`} className={`tag ${w.world === cur.world ? 'or' : ''}`} aria-current={w.world === cur.world ? 'page' : undefined}>{nameOf(w)}</Link>
          ))}
        </nav>
      )}

      {mode === 'play' && (
        <>
          <p className="small mut" style={{ margin: '6px 0 10px' }}>
            {nameOf(cur)} · {t(`Your best score: ${Number(cur.best_score) || 0} (level ${Number(cur.best) || 0})`, `أعلى نتيجة لك: ${Number(cur.best_score) || 0} (المستوى ${Number(cur.best) || 0})`)}
            {pts > 0 && <> · {t(`+${pts} shop points the first time you answer each question right`, `+${pts} نقطة في المتجر أول مرة تجيب فيها عن كل سؤال صح`)}</>}
            {Number(cur.questions) === 0 && <> · {t('Questions will be added soon.', 'ستُضاف الأسئلة قريبًا.')}</>}
          </p>
          <p className="small mut" style={{ margin: '0 0 10px' }}>{t('Your score comes from the questions: each right answer in time gives 10 points, up to 5 more for answering fast, and 1 more for each level above level 1. A loss sends you back to the start of the same level.', 'نتيجتك من الأسئلة: كل إجابة صحيحة في الوقت = 10 نقاط، وحتى 5 زيادة للإجابة السريعة، ونقطة زيادة عن كل مستوى بعد المستوى الأول. الخسارة تعيدك إلى بداية نفس المستوى.')}</p>
          <QuestPlay key={cur.world} world={cur.world} best0={Number(cur.best) || 0} bestScore0={Number(cur.best_score) || 0} level0={Number(cur.level) || 1} />
        </>
      )}

      {mode === 'free' && (
        <>
          <div className="panel qpromo" role="note">
            <b>{t('Your free game', 'محاولتك المجانية')}</b>
            <p className="small" style={{ margin: '4px 0 0' }}>{t('You can play once for free, up to level 5, without questions. Students in a course answer questions at the doors, earn points and enter the prize draw.', 'يمكنك اللعب مرة واحدة مجانًا حتى المستوى 5 بدون أسئلة. طلاب الكورسات يجيبون عن الأسئلة عند الأبواب ويجمعون النقاط ويدخلون السحب على الجائزة.')}</p>
          </div>
          <QuestPlay key={`${cur.world}-trial`} world={cur.world} trial />
          {passCard}
        </>
      )}

      {mode === 'used' && (
        <div className="panel qpromo" role="note">
          <span className="qpromo-ic" aria-hidden="true">🎮</span>
          <b>{t('Keep playing with questions', 'كمّل اللعب بالأسئلة')}</b>
          <p className="small" style={{ margin: '4px 0 8px' }}>{t('You have used your free game. Students in a course play with no limit: they answer questions at the doors, earn points, climb the ranking and enter the prize draw.', 'استخدمت محاولتك المجانية. طلاب الكورسات يلعبون بلا حد: يجيبون عن الأسئلة عند الأبواب، ويجمعون النقاط، ويصعدون في الترتيب، ويدخلون السحب على الجائزة.')}</p>
          <Link className="btn" href="/subjects">{t('See the courses', 'تصفّح الكورسات')}</Link>
        </div>
      )}
      {mode === 'used' && passCard}

      <h3>{t('Ranking: highest score', 'الترتيب: أعلى نتيجة')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every student who has played, by student code. Beat a higher score and your code moves up.', 'كل الطلاب الذين لعبوا، بكود الطالب. حقّق نتيجة أعلى ليرتفع كودك في الترتيب.')}</p>
      {hasRival && <p className="qrivalnote small" role="note">{t('The contest has rivals from the academy to challenge you, and the prize goes to the highest enrolled student.', 'المسابقة فيها منافسون من الأكاديمية للتحدي، والجائزة لأعلى طالب مشترك.')}</p>}
      {!board.length ? <p className="panel mut">{t('No one has played yet. Be the first!', 'لم يلعب أحد بعد. كن الأول!')}</p> : (
        <ol className="board qboard">
          {board.map((r) => {
            const url = r.avatar ? pics[r.avatar] : null;
            return (
              <li key={`${r.rank}-${r.label}-${r.rival ? 'r' : 's'}`} className={r.me ? 'me' : ''}>
                <span className="rk">{Number(r.rank) <= 3 ? ['🥇', '🥈', '🥉'][Number(r.rank) - 1] : `#${r.rank}`}</span>
                <span className="qwho">
                  {url ? <img className="qav" src={url} alt="" loading="lazy" /> : <span className="qav ini" aria-hidden="true">{initials(r.label)}</span>}
                  <span dir="ltr" className="qlabel">{r.label}{r.me ? ` (${t('you', 'أنت')})` : ''}</span>
                </span>
                <span><b dir="ltr">{Number(r.score) || 0}</b> <small className="mut">{t('points', 'نقطة')}</small></span>
              </li>
            );
          })}
        </ol>
      )}
    </div></div>
  );
}
