import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import SubjectForm from '../SubjectForm';

export default async function NewSubject() {
  const { sb, profile } = await requireAdmin();
  const [{ data: unis }, { data: teachers }] = await Promise.all([
    sb.from('universities').select('id, name, kind').order('kind').order('name'),
    profile.role === 'admin' ? sb.from('profiles').select('id, full_name').in('role', ['teacher', 'admin']).order('full_name') : { data: null },
  ]);
  return (
    <div className="band"><div className="wrap">
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>‹ Courses</Link>
      <h2>New course</h2>
      {!unis?.length ? <p className="panel">Add a university first in <Link href="/staff/universities">Universities</Link>.</p>
        : <SubjectForm unis={unis} teachers={teachers} paid={paymentsEnabled()} />}
    </div></div>
  );
}
