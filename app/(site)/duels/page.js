import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Duels' };

// Duels: two classmates answer the same timed questions from their course. Each plays alone, when he likes,
// and nobody sees the other's score until both finish. The teacher turns duels on for his course.
export default async function Duels() {
  const { user, profile } = await requireStudent();
  const { t } = await getT();
  const ad = supabaseAdmin();
  const student = profile.role === 'student';
  const [{ data: subs, error }, { data: fs }] = await Promise.all([
    ad.from('subjects').select('id, name, teacher_id').eq('duels_on', true).order('name').limit(100),
    ad.from('fun_settings').select('duels_all_on').maybeSingle(),
  ]);
  const closed = fs?.duels_all_on === false;
  let mine = [];
  if (!error && subs?.length) {
    if (student) {
      const ok = await Promise.all(subs.map(async (s) => (await ad.rpc('duel_student_ok', { p_subject: s.id, p_student: user.id })).data === true));
      mine = subs.filter((_, i) => ok[i]);
    } else {
      const { data: own } = await ad.from('staff_subjects').select('subject_id').eq('staff_id', user.id);
      const ids = new Set((own || []).map((o) => o.subject_id));
      mine = subs.filter((s) => profile.role === 'admin' || s.teacher_id === user.id || ids.has(s.id));
    }
  }
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>
      <Link className="back" href="/dashboard" style={{ color: 'var(--mut)' }}>{t('‹ Home', '‹ الرئيسية')}</Link>
      <h2>{t('Duels', 'التحديات')} ⚔️</h2>
      {closed && profile.role === 'admin' && <p className="small err">{t('Duels are turned off for students on the Game settings page.', 'التحديات متوقفة للطلاب من صفحة إعدادات اللعبة.')}</p>}
      <p className="small mut" style={{ marginTop: 0 }}>{t('Challenge a classmate by his code, or post an open challenge for anyone in your course. You both answer the same timed questions, each on your own time. Nobody sees the other\'s score until you have both finished; then the winner goes up on the course wall and wins streaks 🔥.',
        'تحدَّ زميلك بكوده، أو انشر تحديًا مفتوحًا لأي زميل في الكورس. كل واحد يجاوب على نفس الأسئلة الموقوتة في الوقت اللي يناسبه. محدش يعرف نتيجة التاني غير لما الاتنين يخلصوا، وبعدها الفائز يظهر على لوحة الكورس ويكسب استريكات 🔥.')}</p>
      {closed && profile.role !== 'admin' ? <p className="panel mut">{t('Duels are closed for now.', 'التحديات مغلقة حاليًا.')}</p>
        : error ? <p className="panel mut">{t('Duels are not ready yet.', 'التحديات غير جاهزة بعد.')}</p>
        : !mine.length ? <p className="panel mut">{t('None of your courses has duels yet. Your teacher can turn them on.', 'لا يوجد تحديات في كورساتك بعد، ويمكن للمدرس تفعيلها.')}</p> : (
          <div className="stack">
            {mine.map((s) => (
              <Link key={s.id} className="panel duelcourse" href={`/duels/${s.id}`}>
                <b dir="auto">{s.name}</b><span className="btn sm">{t('Open', 'فتح')}</span>
              </Link>
            ))}
          </div>
        )}
    </div></div>
  );
}
