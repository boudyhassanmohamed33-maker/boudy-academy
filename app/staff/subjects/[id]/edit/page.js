import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { canManage } from '@/lib/staff';
import { paymentsEnabled } from '@/lib/site';
import { deleteSubject } from '@/app/actions/staff';
import ConfirmButton from '@/components/Confirm';
import SubjectForm from '../../SubjectForm';

export default async function EditSubject({ params }) {
  const { id } = await params;
  const { sb, user, profile } = await requireAdmin();
  const { data: s } = await sb.from('subjects').select('*').eq('id', id).single();
  if (!s || !(await canManage(sb, s.id))) notFound();
  const [{ data: unis }, { data: teachers }] = await Promise.all([
    sb.from('universities').select('id, name, kind').order('kind').order('name'),
    profile.role === 'admin' ? sb.from('profiles').select('id, full_name').in('role', ['teacher', 'admin']).order('full_name') : { data: null },
  ]);
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>‹ موادي</Link>
      <h2>{s.name}: {paymentsEnabled() ? 'السعر والتفاصيل' : 'التفاصيل'}</h2>
      <SubjectForm unis={unis || []} teachers={teachers} s={s} paid={paymentsEnabled()} />
      <form action={deleteSubject} className="wiz" style={{ marginTop: 24 }}>
        <input type="hidden" name="id" value={s.id} />
        <ConfirmButton msg="حذف المادة هيمسح كل حصصها وملفاتها. متأكد؟">حذف المادة</ConfirmButton>
      </form>
    </div></div>
  );
}
