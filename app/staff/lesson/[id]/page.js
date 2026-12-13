import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { bunnyEnabled } from '@/lib/bunny';
import LessonWizard from '../LessonWizard';
import { getT } from '@/lib/lang';
import ItemsManager from '@/components/ItemsManager';

export default async function EditLesson({ params, searchParams }) {
  const sp = await searchParams;
  const { lang, t } = await getT();
  const { id } = await params;
  const { sb, user, profile } = await requireTeacher();
  const { data: lesson } = await sb.from('lessons').select('*, subjects(id, name, color, teacher_id, universities(name))').eq('id', id).single();
  if (!lesson || !(await canManage(sb, lesson.subject_id))) notFound();
  const [{ data: links }, { data: items }] = await Promise.all([
    sb.from('lesson_videos').select('video_url, solution_url, pdf_url, solution_pdf_url').eq('lesson_id', id).maybeSingle(),
    sb.from('content_items').select('id, kind, title, file_path, position, content_item_links(url)').eq('lesson_id', id).order('position').order('created_at'),
  ]);
  const list = (items || []).map((x) => ({ id: x.id, kind: x.kind, title: x.title, file_path: x.file_path, has_link: !!(x.content_item_links?.url || x.content_item_links?.[0]?.url) }));
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${lesson.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {lesson.subjects?.name}</Link>
      <h2>{t('Edit lesson', 'تعديل الدرس')}: {lesson.title}</h2>
      {sp?.ok === 'lesson' && <p className="okmsg">{t('Lesson saved. Add more videos, sheets and solutions below if you need.', 'تم حفظ الدرس. أضف فيديوهات وشيتات وحلول أخرى بالأسفل إذا احتجت.')}</p>}
      <div className="stack">
        <ItemsManager parentType="lesson" parentId={lesson.id} folder={lesson.subject_id} items={list} />
        <details className="box" open={sp?.ok !== 'lesson'}><summary>{t('Title, main video, files, price and chapters', 'العنوان والفيديو الأساسي والملفات والسعر والفصول')}</summary>
          <LessonWizard subjects={[lesson.subjects]} lesson={lesson} links={links} bunny={bunnyEnabled()} />
        </details>
      </div>
    </div></div>
  );
}
