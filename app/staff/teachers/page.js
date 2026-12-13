import { requireAdmin } from '@/lib/auth';
import { setTeacherActive } from '@/app/actions/staff';
import Form from './Form';

export default async function Teachers() {
  const { sb } = await requireAdmin();
  const { data: list } = await sb.from('profiles').select('id, full_name, email, phone, role, blocked').in('role', ['teacher', 'admin']).order('full_name');
  return (
    <div className="band"><div className="wrap two">
      <Form />
      <div className="cards">
        {(list || []).map((t) => (
          <div className={`ci ${t.blocked ? 'off' : ''}`} key={t.id}>
            <span><b>{t.full_name}</b> <span className="tag">{t.role === 'admin' ? 'المدير' : 'مدرس'}</span><br /><span className="small mut" dir="ltr">{t.email} {t.phone}</span></span>
            {t.role === 'teacher' && (
              <form action={setTeacherActive}>
                <input type="hidden" name="id" value={t.id} /><input type="hidden" name="blocked" value={t.blocked ? 'false' : 'true'} />
                <button className={t.blocked ? 'btn sm' : 'btn sm del'}>{t.blocked ? 'تفعيل' : 'إيقاف'}</button>
              </form>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
