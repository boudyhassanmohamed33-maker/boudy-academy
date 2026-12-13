import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import Avatar from '@/components/Avatar';
import Ar from '@/components/Ar';
import { cairoDate } from '@/lib/util';
import PwForm from './PwForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Accounts' };

// Admin only: every student account with its sign-in email, and a way to set a new password.
// Passwords are kept only as hashes by Supabase, so they can't be shown; the admin sets a new one instead.
export default async function Accounts({ searchParams }) {
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const term = String(sp?.q || '').replace(/[^\p{L}\p{N}@._+\- ]/gu, '').trim().slice(0, 60);
  const page = Math.max(0, Number(sp?.p) || 0);
  let q = sb.from('profiles')
    .select('id, full_name, email, phone, guardian_phone, blocked, created_at, avatar_path, universities(name, kind)', { count: 'exact' })
    .eq('role', 'student').order('created_at', { ascending: false }).range(page * 50, page * 50 + 49);
  if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  const { data: rows, count } = await q;
  return (
    <div className="band" style={{ paddingTop: 12 }}>
      <div className="wrap" style={{ maxWidth: 'none' }}>
        <h2>Accounts <span className="mut" style={{ fontSize: 18 }}>({count || 0})</span></h2>
        <form className="row" style={{ display: 'flex', gap: 8, margin: '6px 0 18px', maxWidth: 520 }}>
          <label className="f" style={{ flex: 1, margin: 0 }}>
            <input name="q" defaultValue={term} placeholder="Name, email or phone" aria-label="Search" />
            <Ar>ابحث بالاسم أو البريد الإلكتروني أو رقم الهاتف</Ar>
          </label>
          <button className="btn">Search</button>
        </form>
        <div className="tablewrap card" style={{ padding: 0 }}>
          <table className="acct">
            <thead><tr><th>Student</th><th>Sign-in email</th><th>Mobile</th><th>Track</th><th>Status</th><th>Joined</th><th>New password<Ar>أدخل كلمة مرور جديدة ثم أبلغ بها الطالب</Ar></th></tr></thead>
            <tbody>
              {!rows?.length && <tr><td colSpan={7} className="mut">No accounts found.</td></tr>}
              {(rows || []).map((r) => (
                <tr key={r.id}>
                  <td><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={r.id} path={r.avatar_path} name={r.full_name} size={36} /><Link href={`/staff/students?q=${encodeURIComponent(r.email || '')}&s=${r.id}`}><b>{r.full_name || '—'}</b></Link></span></td>
                  <td dir="ltr">{r.email}</td>
                  <td dir="ltr">{r.phone || '—'}{r.guardian_phone && <div className="small mut">Guardian {r.guardian_phone}</div>}</td>
                  <td>{r.universities?.kind === 'school' ? 'Thanaweya Amma' : r.universities?.name || '—'}</td>
                  <td>{r.blocked ? <span className="tag bad">Banned</span> : <span className="tag ok">Active</span>}</td>
                  <td className="small">{cairoDate(r.created_at)}</td>
                  <td><PwForm id={r.id} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(count || 0) > 50 && (
          <p style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            {page > 0 && <Link className="btn sm ghost" href={`?q=${encodeURIComponent(term)}&p=${page - 1}`}>‹ Previous</Link>}
            {(page + 1) * 50 < count && <Link className="btn sm ghost" href={`?q=${encodeURIComponent(term)}&p=${page + 1}`}>Next ›</Link>}
          </p>
        )}
      </div>
    </div>
  );
}
