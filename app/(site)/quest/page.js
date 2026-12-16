import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import QuestPlay from '@/components/quest/QuestPlay';
import QuestPassCard from '@/components/quest/QuestPassCard';
import QuestFree from '@/components/quest/QuestFree';
import QuestPrizes from '@/components/quest/QuestPrizes';
import { signMany } from '@/lib/media';
import { firstWhatsApp, waLink } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'BoUdy Quest' };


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
  const [{ data: worlds0 }, { data: fs }, { data: prizes0 }] = await Promise.all([
    sb.rpc('quest_worlds'),
    sb.from('fun_settings').select('quest_prize, quest_prize_until, quest_points, quest_pass_on, quest_pass_price, quest_pass_wallet, quest_pass_proof').eq('id', true).maybeSingle(),
    sb.rpc('quest_prize_list'),
  ]);
  const worlds = Array.isArray(worlds0) ? worlds0 : [];
  const prizes = Array.isArray(prizes0) ? prizes0 : [];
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
  const [pics, prizePics] = await Promise.all([
    signMany('avatars', [...board.map((r) => r.avatar), win?.avatar_path, ...prizes.map((r) => r.leader_avatar)], 900),
    signMany('quest-media', prizes.map((r) => r.image), 900),
  ]);
  const hasRival = board.some((r) => r.rival);
  const pts = Number(fs?.quest_points) || 0;
  const nameOf = (w) => (w.world === ACADEMY ? t('BoUdy Academy', 'أكاديمية BoUdy') : w.name);
  const outsider = pass !== 'course' && mode !== 'play';
  const passOn = !!fs?.quest_pass_on;
  const proof = passOn && outsider ? proofOf(fs.quest_pass_proof, await firstWhatsApp(sb)) : null;
  // round 28: the transfer numbers and the lines at the doors of the free game (empty until the SQL file runs)
  const { data: r28 } = outsider ? await sb.from('fun_settings').select('pay_cash, pay_instapay, quest_pitch').eq('id', true).maybeSingle() : { data: null };
  const passCard = passOn && outsider ? (
    <QuestPassCard price={Number(fs.quest_pass_price) || 0} wallet={fs.quest_pass_wallet || ''} cash={r28?.pay_cash || ''} instapay={r28?.pay_instapay || ''} proof={proof} pending={pass === 'pending'} />
  ) : null;
  const pitch = String(r28?.quest_pitch || '').split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 20);
  const PITCH = pitch.length ? pitch : [
    t('At BoUdy Academy every lesson is explained step by step, in a simple way, with questions on every lesson.', 'في أكاديمية BoUdy كل درس مشروح خطوة بخطوة بأسلوب مبسّط، مع أسئلة على كل درس.'),
    t('Our revision sessions predicted most of the exam questions.', 'مراجعاتنا توقعت معظم أسئلة الامتحانات.'),
    t('Students get coupons and discounts from time to time.', 'للطلاب كوبونات وخصومات من وقت لآخر.'),
    t('A symbolic price that suits every student.', 'سعر رمزي يناسب كل الطلاب.'),
    t('Students in a course answer here, win 🔥 streaks and enter the prize draw.', 'طلاب الكورسات يجيبون هنا ويكسبون 🔥 استريكات ويدخلون السحب على الجوائز.'),
  ];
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
      <QuestPrizes rows={prizes} pics={prizePics} avs={pics} worlds={worlds.map((w) => w.world)} />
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
            {pts > 0 && <> · {t(`+${pts} 🔥 streaks the first time you answer each question right`, `+${pts} 🔥 استريك أول مرة تجيب فيها عن كل سؤال صح`)}</>}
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
            <p className="small" style={{ margin: '4px 0 8px' }}>{t('Play for free, without questions and with no level limit, until your lives run out or you leave. Contest players answer questions at the doors, earn 🔥 streaks and enter the prize draw.', 'العب مجانًا بدون أسئلة وبلا حد للمستويات، حتى تنفد أرواحك أو تخرج. المشتركون في المسابقة يجيبون عن الأسئلة عند الأبواب ويكسبون 🔥 استريكات ويدخلون السحب على الجوائز.')}</p>
            <a className="btn sm" href="#join">🎟️ {t('Join the contest', 'اشترك في المسابقة')}</a>
          </div>
          <QuestFree key={`${cur.world}-trial`} world={cur.world} pitch={PITCH} />
        </>
      )}

      {outsider && (
        <section id="join" className="panel qpromo qjoinbox" aria-labelledby="qjoin-h">
          <h3 id="qjoin-h" style={{ margin: '0 0 4px' }}>🎟️ {t('Join the contest', 'اشترك في المسابقة')}</h3>
          <p className="small" style={{ margin: '0 0 8px' }}>
            {mode === 'used'
              ? t('You have used your free game. Join the contest to play with questions, earn 🔥 streaks, climb the ranking and enter the prize draw.', 'استخدمت محاولتك المجانية. اشترك في المسابقة لتلعب بالأسئلة، وتكسب 🔥 استريكات، وتصعد في الترتيب، وتدخل السحب على الجوائز.')
              : t('Join the contest to play with questions, earn 🔥 streaks, climb the ranking and enter the prize draw.', 'اشترك في المسابقة لتلعب بالأسئلة، وتكسب 🔥 استريكات، وتصعد في الترتيب، وتدخل السحب على الجوائز.')}
          </p>
          {passCard || <p className="small mut" style={{ margin: 0 }}>{t('Joining the contest is not open right now. Ask the academy in the messages.', 'الاشتراك في المسابقة غير متاح الآن. اسأل الأكاديمية في الرسائل.')}</p>}
        </section>
      )}

      <h3>{t('Ranking: highest score', 'الترتيب: أعلى نتيجة')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every student who has played, by student code. Beat a higher score and your code moves up.', 'كل الطلاب الذين لعبوا، بكود الطالب. حقّق نتيجة أعلى ليرتفع كودك في الترتيب.')}</p>
      {hasRival && <p className="qrivalnote small" role="note">{t('The contest has rivals from the academy to challenge you, and the prizes go to the highest enrolled students.', 'المسابقة فيها منافسون من الأكاديمية للتحدي، والجوائز لأعلى الطلاب المشتركين.')}</p>}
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
