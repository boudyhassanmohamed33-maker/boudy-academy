import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireTeacher } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { ReviewForm, MaterialForm } from './Forms';
import { getT } from '@/lib/lang';

export default async function AddExtra({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const { sb, user, profile } = await requireTeacher();
  const { data: s } = await sb.from('subjects').select('id, name, teacher_id').eq('id', id).single();
  if (!s || !(await canManage(sb, s.id))) notFound();
  const review = sp?.type !== 'material';
  const { t } = await getT();
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href={`/staff/subjects/${s.id}`} style={{ color: 'var(--mut)' }}>‹ {s.name}</Link>
      <h2>{review ? t('New review', 'مراجعة جديدة') : t('Book or question bank', 'كتاب أو بنك أسئلة')}</h2>
      {review ? <ReviewForm subjectId={s.id} /> : <MaterialForm subjectId={s.id} />}
    </div></div>
  );
}
