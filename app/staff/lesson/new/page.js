import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { scopeSubjects } from '@/lib/staff';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';

export default async function NewLesson({ searchParams }) {
  const sp = await searchParams;
  const { sb, user, profile } = await requireTeacher();
  let q = sb.from('subjects').select('id, name, color, universities(name)').order('name');
  q = await scopeSubjects(q, sb, user, profile);
  const { data: subjects } = await q;
  const preset = subjects?.some((s) => s.id === sp?.subject) ? sp.subject : '';
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={preset ? `/staff/subjects/${preset}` : '/staff'} style={{ color: 'var(--mut)' }}>‹ Back</Link>
      <h2>New lesson</h2>
      {!subjects?.length ? <div className="empty"><div className="em">📚</div>{profile.role === 'admin' ? <><p>Add a course first.</p><Link className="btn big" href="/staff/subjects/new">Add course</Link></> : <p>No courses are assigned to you yet.</p>}</div>
        : <LessonWizard subjects={subjects} presetSubject={preset} bunny={bunnyEnabled()} />}
    </div></div>
  );
}
