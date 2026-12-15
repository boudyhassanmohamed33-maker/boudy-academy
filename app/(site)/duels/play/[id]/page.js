import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import DuelPlay from '@/components/duel/DuelPlay';
import { acceptDuel, declineDuel } from '@/app/actions/duels';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Duel' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PlayDuel({ params }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { sb, user, profile } = await requireStudent();
  const { t } = await getT();
  if (profile.role !== 'student') notFound();
  const ad = supabaseAdmin();
  const { data: d } = await ad.from('duels').select('id, subject_id, a, b, status, subjects(name)').eq('id', id).maybeSingle();
  if (!d) notFound();
  const mineSide = d.a === user.id || d.b === user.id;
  const canTake = d.status === 'open' && d.a !== user.id && (!d.b || d.b === user.id);
  if (!mineSide && !canTake) notFound();
  const { data: rows } = await sb.rpc('duel_mine', { p_subject: d.subject_id });
  const row = (Array.isArray(rows) ? rows : []).find((r) => r.id === id) || null;
  const back = <Link className="back" href={`/duels/${d.subject_id}`} style={{ color: 'var(--mut)' }}>{t('‹ Duels', '‹ التحديات')}</Link>;
  const title = <h2><span dir="auto">{d.subjects?.name || ''}</span> · {row?.other_name ? <span dir="auto">{t('vs', 'ضد')} {row.other_name}</span> : t('Open challenge', 'تحدٍّ مفتوح')} ⚔️</h2>;
  let body;
  if (canTake) {
    body = (
      <div className="panel">
        <p>{t('Answer the same questions your classmate answered. The result shows when you finish.', 'جاوب على نفس الأسئلة اللي جاوبها زميلك، والنتيجة تظهر لما تخلص.')}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <form action={acceptDuel}><input type="hidden" name="id" value={id} /><button className="btn">{t('Accept and play', 'اقبل والعب')}</button></form>
          {d.b === user.id && <form action={declineDuel}><input type="hidden" name="id" value={id} /><button className="btn ghost">{t('Decline', 'رفض')}</button></form>}
        </div>
      </div>
    );
  } else if (row?.status === 'done') {
    const draw = row.my_score === row.their_score && row.won !== true;
    body = (
      <div className={`panel duelfinal ${row.won ? 'won' : ''}`}>
        <h3 style={{ marginTop: 0 }}>{row.won ? t('You won!', 'فزت!') + ' 🏆' : draw ? t('A draw', 'تعادل') : t('Not this time', 'المرة الجاية')}</h3>
        <p style={{ fontSize: 22, margin: '6px 0' }}><b>{t('You', 'أنت')}</b> <span dir="ltr">{row.my_score} : {row.their_score}</span> <b dir="auto">{row.other_name}</b></p>
        <p className="small mut">{row.my_right}/{row.total} · {row.their_right}/{row.total}</p>
        <Link className="btn" href={`/duels/${d.subject_id}`}>{t('Another duel', 'تحدٍّ آخر')}</Link>
      </div>
    );
  } else if (row?.my_done) {
    body = (
      <div className="panel">
        <p><b>{t(`You finished with ${row.my_score} (${row.my_right} of ${row.total} right).`, `أنهيت بنتيجة ${row.my_score} (${row.my_right} من ${row.total} صحيحة).`)}</b></p>
        <p className="mut">{row.status === 'open' && !row.other_name ? t('Your open challenge waits for a classmate to take it.', 'تحديك المفتوح في انتظار زميل يقبله.')
          : t('Waiting for the other side to finish… the winner shows then, and you get a notification.', 'في انتظار الطرف الآخر… الفائز يظهر بعدها ويصلك إشعار.')}</p>
      </div>
    );
  } else if (d.status === 'open' || d.status === 'live') {
    body = <DuelPlay id={id} />;
  } else {
    body = <p className="panel mut">{t('This duel is over.', 'هذا التحدي انتهى.')}</p>;
  }
  return <div className="band"><div className="wrap" style={{ maxWidth: 720 }}>{back}{title}{body}</div></div>;
}
