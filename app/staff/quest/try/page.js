import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isTeacher, isAdmin } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { canManage } from '@/lib/staff';
import { ACADEMY, worldOf, worldParam } from '@/lib/quest/world';
import QuestPlay from '@/components/quest/QuestPlay';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Try BoUdy Quest' };

// the team tries the game as students will see it; nothing is saved and the question doors show a sample
export default async function QuestTry({ searchParams }) {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isTeacher(profile) || isAdmin(profile))) notFound();
  const sp = await searchParams;
  const world = worldOf(sp?.w);
  if (world === ACADEMY ? !isAdmin(profile) : !(await canManage(sb, world))) notFound();
  let q = sb.from('quest_levels').select('title, theme, difficulty').eq('active', true).order('position').order('created_at').order('id');
  q = world === ACADEMY ? q.is('subject_id', null) : q.eq('subject_id', world);
  const { data: made } = await q;
  const n = Math.max(1, Math.min(100000, Math.round(Number(sp?.n)) || 1));
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 900 }}>
      <Link className="back" href={`/staff/quest?w=${worldParam(world)}`} style={{ color: 'var(--mut)' }}>{t('‹ BoUdy Quest', '‹ تحدّي BoUdy')}</Link>
      <h2>{t(`Try level ${n}`, `تجربة المستوى ${n}`)}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('This is a try: nothing is saved and the doors show a sample instead of a real question.', 'هذه تجربة: لا يُحفظ شيء، وتظهر الأبواب مثالًا بدل سؤال حقيقي.')}</p>
      <QuestPlay world={world} preview={{ made: made || [], start: n }} />
    </div></div>
  );
}
