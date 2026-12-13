import { requireAdmin } from '@/lib/auth';
import { addSupport, deleteSupport } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';

// The admin sets the WhatsApp and phone numbers that everyone sees on the Support page.
export default async function StaffSupport() {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const { data } = await sb.from('support_contacts').select('id, kind, label, number, position').order('position').order('created_at');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <h2>{t('Support numbers', 'أرقام الدعم')}</h2>
      <p className="small mut">{t('These show on the', 'تظهر هذه الأرقام في')}{' '}<a href="/support">{t('Support page', 'صفحة الدعم')}</a>{' '}{t('for students and visitors. Use the order number to sort them (smaller shows first).', 'للطلاب والزوار. استخدم رقم الترتيب لترتيبها (الأصغر يظهر أولًا).')}</p>
      <div className="panel">
        <ActForm action={addSupport} submit={t('Add number', 'إضافة رقم')}>
          <div className="row2">
            <label className="f">Type
              <select name="kind" defaultValue="whatsapp"><option value="whatsapp">{t('WhatsApp', 'واتساب')}</option><option value="phone">{t('Phone call', 'اتصال هاتفي')}</option></select>
              <Ar>واتساب أو اتصال</Ar>
            </label>
            <label className="f">{t('Number', 'الرقم')}<input name="number" type="tel" required maxLength={24} placeholder="01012345678" dir="ltr" /><Ar>الرقم</Ar></label>
          </div>
          <div className="row2">
            <label className="f">{t('Label', 'الاسم الظاهر')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="label" maxLength={60} placeholder={t('Payments, Technical help…', 'المدفوعات، الدعم الفني…')} /><Ar>اسم يظهر للطالب</Ar></label>
            <label className="f">{t('Order', 'الترتيب')}<input name="position" type="number" defaultValue={0} /></label>
          </div>
        </ActForm>
      </div>
      <div className="tablewrap" style={{ marginTop: 14 }}><table className="acct">
        <thead><tr><th>{t('Type', 'النوع')}</th><th>{t('Number', 'الرقم')}</th><th>{t('Label', 'الاسم الظاهر')}</th><th>{t('Order', 'الترتيب')}</th><th></th></tr></thead>
        <tbody>
          {!data?.length && <tr><td colSpan={5} className="mut">{t('No numbers yet.', 'لا توجد أرقام بعد.')}</td></tr>}
          {(data || []).map((c) => (
            <tr key={c.id}>
              <td>{c.kind === 'whatsapp' ? 'WhatsApp' : 'Phone'}</td><td dir="ltr">{c.number}</td><td>{c.label || '—'}</td><td>{c.position}</td>
              <td><form action={deleteSupport}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg={t('Remove this number?', 'إزالة هذا الرقم؟')}>{t('Remove', 'إزالة')}</ConfirmButton></form></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div></div>
  );
}
