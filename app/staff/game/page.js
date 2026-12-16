import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import QuestPlay from '@/components/quest/QuestPlay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Try the game' };

// The admin team (and the admin) try BoUdy Quest as a player: the real levels, doors and questions, practice only.
// Nothing is saved: no streaks, score, ranking row, prize or draw. They cannot change anything in the game here.
// Under it: the ranking of each world with every player's game streaks (read only).
export default async function TryGame({ searchParams }) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !profile || profile.blocked || !['admin', 'manager'].includes(profile.role)) notFound();
  const sp = await searchParams;
  const [{ data: w0 }, { data: b0 }] = await Promise.all([sb.rpc('quest_practice_worlds'), sb.rpc('quest_watch')]);
  const worlds = Array.isArray(w0) ? w0 : [];
  const board = Array.isArray(b0) ? b0 : [];
  const want = worldOf(sp?.w);
  const cur = worlds.find((w) => w.world === want) || worlds[0] || { world: ACADEMY, name: null, questions: 0 };
  const nameOf = (w) => (w.world === ACADEMY ? t('BoUdy Academy', 'أكاديمية BoUdy') : w.name);
  const rows = board.filter((r) => r.world === cur.world);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <h2>{t('Try the game', 'جرّب اللعبة')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Play BoUdy Quest the way students play it, with the real levels, doors and questions, to check that it runs well. This is practice only: nothing is saved, and you get no streaks, ranking row or draw entry.', 'العب تحدّي BoUdy كما يلعبه الطلاب، بنفس المستويات والأبواب والأسئلة الحقيقية، لتتأكد أنها تعمل جيدًا. هذه تجربة فقط: لا يُحفظ شيء، ولا تحصل على استريكات أو مكان في الترتيب أو دخول السحب.')}</p>
      {worlds.length > 1 && (
        <nav className="qworlds" aria-label={t('Game worlds', 'عوالم اللعبة')}>
          {worlds.map((w) => (
            <Link key={w.world} href={`/staff/game?w=${worldParam(w.world)}`} className={`tag ${w.world === cur.world ? 'or' : ''}`} aria-current={w.world === cur.world ? 'page' : undefined}>{nameOf(w)}</Link>
          ))}
        </nav>
      )}
      <p className="small mut" style={{ margin: '6px 0 10px' }}>{nameOf(cur)} · {t(`${Number(cur.questions) || 0} questions in the bank`, `${Number(cur.questions) || 0} سؤال في البنك`)}</p>
      <QuestPlay key={cur.world} world={cur.world} practice />

      <h3>{t('Ranking and streaks', 'الترتيب والاستريكات')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Players who play with questions in this world, by best score, with the streaks each one won in the game.', 'اللاعبون بالأسئلة في هذا العالم حسب أعلى نتيجة، مع الاستريكات التي كسبها كل واحد في اللعبة.')}</p>
      {!rows.length ? <p className="panel mut">{t('No one has played with questions yet.', 'لم يلعب أحد بالأسئلة بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>#</th><th>{t('Student', 'الطالب')}</th><th>{t('Best score', 'أعلى نتيجة')}</th><th>{t('Best level', 'أعلى مستوى')}</th><th>{t('Game streaks', 'استريكات اللعبة')}</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.world}-${r.rank}`}>
                <td dir="ltr">{Number(r.rank) <= 3 ? ['🥇', '🥈', '🥉'][Number(r.rank) - 1] : r.rank}</td>
                <td>{r.name || '—'}<div className="small mut" dir="ltr">{r.code || ''}{r.track ? ` · ${r.track}` : ''}</div></td>
                <td dir="ltr">{Number(r.score) || 0}</td>
                <td dir="ltr">{Number(r.best) || 0}</td>
                <td dir="ltr">🔥 {Number(r.streaks) || 0}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div></div>
  );
}
