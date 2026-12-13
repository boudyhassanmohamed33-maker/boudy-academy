import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';
import { getT } from '@/lib/lang';

export default async function EditLesson({ params }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const { sb, user, profile } = await requireTeacher();
  const { data: lesson } = await sb.from('lessons').select('*, subjects(id, name, color, teacher_id, universities(name))').eq('id', id).single();
  if (!lesson || !(await canManage(sb, lesson.subject_id))) notFound();
  const { data: links } = await sb.from('lesson_videos').select('video_url, solution_url, pdf_url, solution_pdf_url').eq('lesson_id', id).maybeSingle();
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${lesson.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {lesson.subjects?.name}</Link>
      <h2>{t('Edit lesson', 'تعديل الدرس')}</h2>
      <LessonWizard subjects={[lesson.subjects]} lesson={lesson} links={links} bunny={bunnyEnabled()} />
    </div></div>
  );
}
