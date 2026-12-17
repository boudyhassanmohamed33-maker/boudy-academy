import { requireAdmin } from '@/lib/auth';
import { addSupport, deleteSupport } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import Ar from '@/components/Ar';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';

// The admin sets the WhatsApp and phone numbers (and, round 31, the InstaPay link) that everyone sees on the Support page.
export default async function StaffSupport() {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const { data } = await sb.from('support_contacts').select('id, kind, label, number, position').order('position').order('created_at');
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 820 }}>
      <h2>{t('Support numbers', 'أرقام الدعم')}</h2>
      <p className="small mut">{t('These show on the', 'تظهر هذه الأرقام في')}{' '}<a href="/support">{t('Support page', 'صفحة الدعم')}</a>{' '}{t('for students and visitors. Use the order number to sort them (smaller shows first).', 'للطلاب والزوار. استخدم رقم الترتيب لترتيبها (الأصغر يظهر أولًا).')}</p>
      <p className="small mut">{t('InstaPay: paste your InstaPay payment link. Students see an "Open InstaPay" button, and on a locked course, its request chat and the game entry card they also see the exact amount with a copy button. The first InstaPay link in the order is the one used there. Cash wallet numbers show on the Support page and on the game entry card. This page is the only place for payment numbers: the game reads them from here.', 'إنستاباي: الصق رابط الدفع الخاص بك. يظهر للطالب زر «افتح إنستاباي»، وفي الكورس المغلق ومحادثة طلب فتحه وبطاقة دخول اللعبة يظهر المبلغ المطلوب بالضبط مع زر نسخ. يُستخدم أول رابط إنستاباي في الترتيب. أرقام محفظة الكاش تظهر في صفحة الدعم وفي بطاقة دخول اللعبة. هذه الصفحة هي المكان الوحيد لأرقام الدفع، واللعبة تأخذها من هنا.')}</p>
      <div className="panel">
        <ActForm action={addSupport} submit={t('Add number', 'إضافة رقم')}>
          <div className="row2">
            <label className="f">{t('Type', 'النوع')}
              <select name="kind" defaultValue="whatsapp"><option value="whatsapp">{t('WhatsApp', 'واتساب')}</option><option value="phone">{t('Phone call', 'اتصال هاتفي')}</option><option value="instapay">{t('InstaPay', 'إنستاباي')}</option><option value="wallet">{t('Cash wallet', 'محفظة كاش')}</option></select>
              <Ar>واتساب أو اتصال أو إنستاباي أو محفظة كاش</Ar>
            </label>
            <label className="f">{t('Number or InstaPay link', 'الرقم أو رابط إنستاباي')}<input name="number" type="text" required maxLength={300} placeholder="01012345678 · https://ipn.eg/S/…" dir="ltr" autoComplete="off" /><Ar>لإنستاباي: الصق رابط الدفع كاملًا</Ar></label>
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
              <td>{c.kind === 'whatsapp' ? t('WhatsApp', 'واتساب') : c.kind === 'instapay' ? t('InstaPay', 'إنستاباي') : c.kind === 'wallet' ? t('Cash wallet', 'محفظة كاش') : t('Phone', 'هاتف')}</td><td dir="ltr" style={{ wordBreak: 'break-all' }}>{c.number}</td><td>{c.label || '—'}</td><td>{c.position}</td>
              <td><form action={deleteSupport}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg={t('Remove this number?', 'إزالة هذا الرقم؟')}>{t('Remove', 'إزالة')}</ConfirmButton></form></td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </div></div>
  );
}
