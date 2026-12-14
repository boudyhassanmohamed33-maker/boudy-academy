import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import QuestPlay from '@/components/quest/QuestPlay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Quest' };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

// BoUdy Quest for the student: pick a world (the academy, or a course with questions), play, and see the ranking.
export default async function Quest({ searchParams }) {
  const { sb } = await requireStudent();
  const { t } = await getT();
  const sp = await searchParams;
  const [{ data: worlds0 }, { data: fs }] = await Promise.all([
    sb.rpc('quest_worlds'),
    sb.from('fun_settings').select('quest_prize, quest_prize_until, quest_points').eq('id', true).maybeSingle(),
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
  const { data: board0 } = await sb.rpc('quest_board', { p_world: cur.world });
  const board = Array.isArray(board0) ? board0 : [];
  const prize = fs?.quest_prize && (!fs.quest_prize_until || String(fs.quest_prize_until) >= today()) ? fs : null;
  const pts = Number(fs?.quest_points) || 0;
  const nameOf = (w) => (w.world === ACADEMY ? t('BoUdy Academy', 'أكاديمية BoUdy') : w.name);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      {head}
      {prize && (
        <div className="qprize" role="note">
          <span aria-hidden="true">🏆</span>
          <div>
            <b dir="auto">{prize.quest_prize}</b>
            <p className="small" style={{ margin: '2px 0 0' }}>
              {t('For the student with the highest score in the ranking below.', 'للطالب صاحب أعلى نتيجة في الترتيب بالأسفل.')}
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
      <p className="small mut" style={{ margin: '6px 0 10px' }}>
        {nameOf(cur)} · {t(`Your best score: ${Number(cur.best_score) || 0} (level ${Number(cur.best) || 0})`, `أعلى نتيجة لك: ${Number(cur.best_score) || 0} (المستوى ${Number(cur.best) || 0})`)}
        {pts > 0 && <> · {t(`+${pts} shop points the first time you answer each question right`, `+${pts} نقطة في المتجر أول مرة تجيب فيها عن كل سؤال صح`)}</>}
        {Number(cur.questions) === 0 && <> · {t('Questions will be added soon.', 'ستُضاف الأسئلة قريبًا.')}</>}
      </p>
      <p className="small mut" style={{ margin: '0 0 10px' }}>{t('Your score comes from the questions: each right answer in time gives 10 points, up to 5 more for answering fast, and 1 more for each level above level 1.', 'نتيجتك من الأسئلة: كل إجابة صحيحة في الوقت = 10 نقاط، وحتى 5 زيادة للإجابة السريعة، ونقطة زيادة عن كل مستوى بعد المستوى الأول.')}</p>
      <QuestPlay key={cur.world} world={cur.world} best0={Number(cur.best) || 0} bestScore0={Number(cur.best_score) || 0} />

      <h3>{t('Ranking: highest score', 'الترتيب: أعلى نتيجة')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every student who has played, by student code. Beat a higher score and your code moves up.', 'كل الطلاب الذين لعبوا، بكود الطالب. حقّق نتيجة أعلى ليرتفع كودك في الترتيب.')}</p>
      {!board.length ? <p className="panel mut">{t('No one has played yet. Be the first!', 'لم يلعب أحد بعد. كن الأول!')}</p> : (
        <ol className="board qboard">
          {board.map((r) => (
            <li key={`${r.rank}-${r.label}`} className={r.me ? 'me' : ''}>
              <span className="rk">{Number(r.rank) <= 3 ? ['🥇', '🥈', '🥉'][Number(r.rank) - 1] : `#${r.rank}`}</span>
              <span dir="ltr">{r.label}{r.me ? ` (${t('you', 'أنت')})` : ''}</span>
              <span><b dir="ltr">{Number(r.score) || 0}</b> <small className="mut">{t(`· level ${r.best}`, `· المستوى ${r.best}`)}</small></span>
            </li>
          ))}
        </ol>
      )}
    </div></div>
  );
}
