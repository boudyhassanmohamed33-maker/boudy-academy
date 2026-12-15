import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { signMany } from '@/lib/media';
import RealApps from '@/components/RealApps';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Real-life application' };

// One lesson's real-life application, for a student who can open the lesson (checked in the database).
export default async function LessonReal({ params }) {
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) notFound();
  const { sb } = await requireStudent();
  const { t } = await getT();
  const [{ data: l }, { data: rows0 }] = await Promise.all([
    sb.from('lessons').select('id, title, subject_id, subjects(name)').eq('id', id).maybeSingle(),
    sb.rpc('my_lesson_real', { p_lesson: id }),
  ]);
  if (!l) notFound();
  const rows = Array.isArray(rows0) ? rows0 : [];
  const pics = await signMany('quest-media', rows.map((r) => r.image), 3600);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <Link className="back" href={`/subjects/${l.subject_id}`} style={{ color: 'var(--mut)' }}>‹ {l.subjects?.name || t('Course', 'الكورس')}</Link>
      <h2>{l.title}</h2>
      {rows.length ? <RealApps rows={rows} pics={pics} />
        : <p className="panel mut">{t('There is nothing here for this lesson yet, or the lesson is not open for you.', 'لا يوجد شيء هنا لهذا الدرس بعد، أو أن الدرس غير مفتوح لك.')}</p>}
    </div></div>
  );
}
