import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';
import { getT } from '@/lib/lang';

export default async function NewLesson({ searchParams }) {
  const { lang, t } = await getT();
  const sp = await searchParams;
  const { sb, user, profile } = await requireTeacher();
  let q = sb.from('subjects').select('id, name, color, universities(name)').order('name');
  q = await scopeSubjects(q, sb, user, profile);
  const { data: subjects } = await q;
  const preset = subjects?.some((s) => s.id === sp?.subject) ? sp.subject : '';
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={preset ? `/staff/subjects/${preset}` : '/staff'} style={{ color: 'var(--mut)' }}>{t('‹ Back', '‹ رجوع')}</Link>
      <h2>{t('New lesson', 'درس جديد')}</h2>
      {!subjects?.length ? <div className="empty"><div className="em">📚</div>{profile.role === 'admin' ? <><p>{t('Add a course first.', 'أضف كورسًا أولًا.')}</p><Link className="btn big" href="/staff/subjects/new">{t('Add course', 'إضافة كورس')}</Link></> : <p>{t('No courses are assigned to you yet.', 'لم تُسند إليك أي كورسات بعد.')}</p>}</div>
        : <LessonWizard subjects={subjects} presetSubject={preset} bunny={profile.role === 'admin' && bunnyEnabled()} upload={profile.role === 'admin'} />}
    </div></div>
  );
}
