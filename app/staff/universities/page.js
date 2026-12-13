import { requireAdmin } from '@/lib/auth';
import { addUniversity, deleteUniversity } from '@/app/actions/staff';
import ConfirmButton from '@/components/Confirm';

export default async function Unis() {
  const { sb } = await requireAdmin();
  const { data: unis } = await sb.from('universities').select('id, name, short, kind, subjects(count)').order('kind', { ascending: false }).order('name');
  return (
    <div className="band"><div className="wrap two">
      <form action={addUniversity} className="panel">
        <h2>جامعة جديدة</h2>
        <p className="small mut">ثانوية عامة موجودة لوحدها فوق، مش محتاج تضيفها.</p>
        <label className="f">الاسم<input name="name" required /></label>
        <label className="f">اختصار <small>اختياري</small><input name="short" dir="ltr" /></label>
        <button className="btn">إضافة</button>
      </form>
      <div className="cards">
        {(unis || []).map((u) => (
          <div className="ci" key={u.id}>
            <span><b>{u.kind === 'school' ? '📘 ' : '🎓 '}{u.name}</b> <span className="small mut">{u.short ? `${u.short} · ` : ''}{u.subjects?.[0]?.count || 0} مادة</span></span>
            {u.kind !== 'school' && <form action={deleteUniversity}><input type="hidden" name="id" value={u.id} /><ConfirmButton msg="حذف الجامعة هيمسح موادها كلها. متأكد؟">حذف</ConfirmButton></form>}
          </div>
        ))}
      </div>
    </div></div>
  );
}
