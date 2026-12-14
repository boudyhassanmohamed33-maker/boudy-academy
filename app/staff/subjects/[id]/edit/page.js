import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { paymentsEnabled } from '@/lib/site';
import { deleteSubject } from '@/app/actions/staff';
import ConfirmButton from '@/components/Confirm';
import SubjectForm from '../../SubjectForm';
import { getT } from '@/lib/lang';
import { sortTracks } from '@/lib/tracks';
import { activeFaculties } from '@/lib/faculties';

export default async function EditSubject({ params }) {
  const { lang, t } = await getT();
  const { id } = await params;
  const { sb, user, profile } = await requireAdmin();
  const facs = (await activeFaculties()).map(({ key, name_en, name_ar }) => ({ key, name_en, name_ar }));
  const { data: s } = await sb.from('subjects').select('*').eq('id', id).single();
  if (!s || !(await canManage(sb, s.id))) notFound();
  const [{ data: unis }, { data: teachers }] = await Promise.all([
    sb.from('universities').select('id, name, kind, position').order('position').order('name'),
    profile.role === 'admin' ? sb.from('profiles').select('id, full_name').in('role', ['teacher', 'admin']).order('full_name') : { data: null },
  ]);
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>{t('‹ Courses', '‹ الكورسات')}</Link>
      <h2>{s.name}: {paymentsEnabled() ? t('Price & details', 'السعر والتفاصيل') : t('Details', 'التفاصيل')}</h2>
      <SubjectForm unis={sortTracks(unis)} teachers={teachers} faculties={facs} s={s} paid={paymentsEnabled()} />
      <form action={deleteSubject} className="wiz" style={{ marginTop: 24 }}>
        <input type="hidden" name="id" value={s.id} />
        <ConfirmButton msg={t('Deleting this course removes all its lessons and files. Continue?', 'حذف هذا الكورس يحذف كل دروسه وملفاته. هل تريد المتابعة؟')}>{t('Delete course', 'حذف الكورس')}</ConfirmButton>
      </form>
    </div></div>
  );
}
