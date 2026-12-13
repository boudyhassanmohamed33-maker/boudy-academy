import { requireAdmin } from '@/lib/auth';
import { addSupport, deleteSupport } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import Ar from '@/components/Ar';

export const dynamic = 'force-dynamic';

// The admin sets the WhatsApp and phone numbers that everyone sees on the Support page.
export default async function StaffSupport() {
  const { sb } = await requireAdmin();
  const { data } = await sb.from('support_contacts').select('id, kind, label, number, position').order('position').order('created_at');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <h2>Support numbers</h2>
      <p className="small mut">These show on the <a href="/support">Support page</a> for students and visitors. Use the order number to sort them (smaller shows first).</p>
      <div className="panel">
        <ActForm action={addSupport} submit="Add number">
          <div className="row2">
            <label className="f">Type
              <select name="kind" defaultValue="whatsapp"><option value="whatsapp">WhatsApp</option><option value="phone">Phone call</option></select>
              <Ar>واتساب أو اتصال</Ar>
            </label>
            <label className="f">Number<input name="number" type="tel" required maxLength={24} placeholder="01012345678" dir="ltr" /><Ar>الرقم</Ar></label>
          </div>
          <div className="row2">
            <label className="f">Label <small>Optional</small><input name="label" maxLength={60} placeholder="Payments, Technical help…" /><Ar>اسم يظهر للطالب</Ar></label>
            <label className="f">Order<input name="position" type="number" defaultValue={0} /></label>
          </div>
        </ActForm>
      </div>
      <div className="tablewrap" style={{ marginTop: 14 }}><table className="acct">
        <thead><tr><th>Type</th><th>Number</th><th>Label</th><th>Order</th><th></th></tr></thead>
        <tbody>
          {!data?.length && <tr><td colSpan={5} className="mut">No numbers yet.</td></tr>}
          {(data || []).map((c) => (
            <tr key={c.id}>
              <td>{c.kind === 'whatsapp' ? 'WhatsApp' : 'Phone'}</td><td dir="ltr">{c.number}</td><td>{c.label || '—'}</td><td>{c.position}</td>
              <td><form action={deleteSupport}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg="Remove this number?">Remove</ConfirmButton></form></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div></div>
  );
}
