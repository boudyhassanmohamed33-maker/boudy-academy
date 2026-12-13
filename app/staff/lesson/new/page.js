import Link from 'next/link';
import { requireStaff } from '@/lib/auth';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';

export default async function NewLesson({ searchParams }) {
  const sp = await searchParams;
  const { sb, user, profile } = await requireStaff();
  let q = sb.from('subjects').select('id, name, color, universities(name)').order('name');
  if (profile.role !== 'admin') q = q.eq('teacher_id', user.id);
  const { data: subjects } = await q;
  const preset = subjects?.some((s) => s.id === sp?.subject) ? sp.subject : '';
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={preset ? `/staff/subjects/${preset}` : '/staff'} style={{ color: 'var(--mut)' }}>‹ رجوع</Link>
      <h2>حصة جديدة</h2>
      {!subjects?.length ? <div className="empty"><div className="em">📚</div><p>ضيف مادة الأول.</p><Link className="btn big" href="/staff/subjects/new">➕ ضيف مادة</Link></div>
        : <LessonWizard subjects={subjects} presetSubject={preset} bunny={bunnyEnabled()} />}
    </div></div>
  );
}
