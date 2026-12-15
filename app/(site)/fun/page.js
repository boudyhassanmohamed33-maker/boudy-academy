import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { cairo } from '@/lib/util';
import { BADGES } from '@/lib/fun';
import { redeemPrize } from '@/app/actions/fun';
import ActForm from '@/components/ActForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Streaks & prizes' };

// The student's points, streak, badges, the weekly ranking of their courses and the prize shop.
export default async function Fun() {
  const { sb, user } = await requireStudent();
  const { lang, t } = await getT();
  const [{ data: me0 }, { data: shop }, { data: wallets }, { data: recent }, { data: mine }] = await Promise.all([
    sb.rpc('fun_me'),
    sb.rpc('fun_shop'),
    sb.rpc('fun_wallets'),
    sb.from('fun_points').select('subject_id, subjects(name)').eq('student_id', user.id).not('subject_id', 'is', null).gt('amount', 0).order('created_at', { ascending: false }).limit(200),
    sb.from('fun_redeems').select('id, prize_title, cost, status, note, created_at').eq('student_id', user.id).order('created_at', { ascending: false }).limit(20),
  ]);
  const me = (Array.isArray(me0) ? me0[0] : me0) || {};
  const courses = [];
  (recent || []).forEach((r) => { if (r.subject_id && !courses.some((c) => c.id === r.subject_id) && courses.length < 4) courses.push({ id: r.subject_id, name: r.subjects?.name || '' }); });
  const boards = await Promise.all(courses.map(async (c) => ({ ...c, rows: (await sb.rpc('fun_board', { p_subject: c.id })).data || [] })));
  const prizes = Array.isArray(shop) ? shop : [];
  const badges = Array.isArray(me.badges) ? me.badges : [];
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <Link className="back" href="/dashboard" style={{ color: 'var(--mut)' }}>{t('‹ Home', '‹ الرئيسية')}</Link>
      <h2>{t('Streaks & prizes', 'الاستريكات والجوائز')}</h2>
      <div className="funstats">
        <div><b>🔥 {Number(me.total) || 0}</b><span>{t('Streaks won', 'استريكات مكتسبة')}</span></div>
        <div><b>{Number(me.week) || 0}</b><span>{t('This week', 'هذا الأسبوع')}</span></div>
        <div><b>📅 {Number(me.streak) || 0}</b><span>{t('Days in a row', 'أيام متتالية')}</span></div>
        <div><b>{Number(me.correct) || 0}</b><span>{t('Right answers', 'إجابات صحيحة')}</span></div>
      </div>
      <p className="small mut">{t('Win streaks by answering the questions and games in your lessons (right from the first try), by watching lessons, handing in homework, passing exams, the BoUdy Quest game, duels and inviting friends. Each teacher sets how many. Come back every day to keep your days in a row.', 'اكسب الاستريكات بالإجابة على الأسئلة والألعاب في دروسك (صحيحة من أول مرة)، وبمشاهدة الدروس وتسليم الواجبات، والنجاح في الامتحانات، ولعبة تحدّي BoUdy، والتحديات، ودعوة أصحابك. كل مدرس يحدد العدد. ادخل كل يوم لتحافظ على أيامك المتتالية.')}</p>

      <h3>{t('Badges', 'الشارات')}</h3>
      <div className="badges">
        {Object.entries(BADGES).map(([k, [icon, en, ar]]) => (
          <span key={k} className={`badge ${badges.includes(k) ? 'on' : ''}`} title={t(en, ar)}><i aria-hidden="true">{icon}</i>{t(en, ar)}</span>
        ))}
      </div>

      <h3>{t('This week\'s ranking', 'ترتيب هذا الأسبوع')}</h3>
      {!boards.length && <p className="panel mut">{t('Answer a lesson activity to join the ranking of your course.', 'أجب على نشاط في أحد الدروس لتدخل ترتيب الكورس.')}</p>}
      <div className="boards">
        {boards.map((b) => (
          <div className="panel" key={b.id}>
            <h4 style={{ marginTop: 0 }}>{b.name}</h4>
            <ol className="board">
              {b.rows.map((r, i) => (
                <li key={i} className={r.me ? 'me' : ''}><span className="rk">{Number(r.rank) <= 3 ? ['🥇', '🥈', '🥉'][Number(r.rank) - 1] : `#${r.rank}`}</span><span dir="auto">{r.me ? t('You', 'أنت') : r.label}</span><b dir="ltr">{r.points}</b></li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      <h3>{t('Prize shop', 'متجر الجوائز')}</h3>
      {(wallets || []).length > 0 && (
        <p className="small">{t('Your streaks with each teacher:', 'استريكاتك مع كل مدرس:')} {(wallets || []).map((w) => <span key={w.teacher_id} className="tag" style={{ marginInlineEnd: 6 }}>{w.teacher_name || t('Teacher', 'المدرس')}: <b dir="ltr">{w.balance}</b></span>)}</p>
      )}
      {!prizes.length && <p className="panel mut">{t('Your teachers have not added prizes yet. Keep collecting streaks!', 'لم يضف مدرسوك جوائز بعد. استمر في جمع الاستريكات!')}</p>}
      <div className="prizes">
        {prizes.map((p) => {
          const can = Number(p.balance) >= p.cost;
          return (
            <div className={`panel prize ${can ? 'can' : ''}`} key={p.id}>
              <div className="prizetop"><span aria-hidden="true">🎁</span><b>{p.title}</b></div>
              {p.details ? <p className="small" style={{ margin: '4px 0' }}>{p.details}</p> : null}
              <p className="small mut" style={{ margin: '4px 0' }}>{p.teacher_name}{p.stock !== null ? ` · ${t(`${p.stock} left`, `متبقٍ ${p.stock}`)}` : ''}</p>
              <div className="prizecost">🔥 {p.cost} <span className="small mut">/ {t('you have', 'معك')} {Number(p.balance) || 0}</span></div>
              {can ? (
                <ActForm action={redeemPrize} submit={t('Get it', 'احصل عليها')} confirm={t(`Use ${p.cost} streaks for "${p.title}"?`, `استخدام ${p.cost} استريك للحصول على «${p.title}»؟`)}>
                  <input type="hidden" name="id" value={p.id} />
                </ActForm>
              ) : <p className="small mut" style={{ margin: 0 }}>{t(`${p.cost - (Number(p.balance) || 0)} more streaks`, `باقي ${p.cost - (Number(p.balance) || 0)} استريك`)}</p>}
            </div>
          );
        })}
      </div>

      {(mine || []).length > 0 && (
        <>
          <h3>{t('My prize requests', 'طلبات جوائزي')}</h3>
          <table className="acct"><tbody>
            {mine.map((r) => (
              <tr key={r.id}><td>{r.prize_title}</td><td dir="ltr">🔥 {r.cost}</td>
                <td><span className={`tag ${r.status === 'approved' ? 'ok' : r.status === 'declined' ? 'bad' : 'or'}`}>{r.status === 'approved' ? t('Received', 'تم الاستلام') : r.status === 'declined' ? t('Declined, streaks returned', 'مرفوض وعادت الاستريكات') : t('Waiting for your teacher', 'في انتظار المدرس')}</span>{r.note ? ` ${r.note}` : ''}</td>
                <td className="small mut">{cairo(r.created_at, lang)}</td></tr>
            ))}
          </tbody></table>
        </>
      )}
    </div></div>
  );
}
