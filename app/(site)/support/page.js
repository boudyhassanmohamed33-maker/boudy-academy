import { supabaseServer } from '@/lib/supabase/server';
import { getT } from '@/lib/lang';
import InstaPayBox from '@/components/InstaPayBox';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Support' };

const digits = (n) => String(n).replace(/[^\d+]/g, '');
// Egyptian numbers like 010… become +2010… for WhatsApp
const wa = (n) => { let d = digits(n).replace(/^\+/, ''); if (d.startsWith('0')) d = '20' + d.slice(1); return `https://wa.me/${d}`; };

// Open to everyone: visitors and students. The admin edits the numbers from the team area.
export default async function Support() {
  const sb = await supabaseServer();
  const { t } = await getT();
  const { data } = await sb.from('support_contacts').select('id, kind, label, number').order('position').order('created_at');
  const list = data || [];
  const whats = list.filter((c) => c.kind === 'whatsapp');
  const phones = list.filter((c) => c.kind === 'phone');
  // round 31: InstaPay rows open the admin's InstaPay link; no amount here (no item is being requested)
  const instas = list.filter((c) => c.kind === 'instapay');
  // round 31: cash wallet numbers (kind 'wallet'), set on «أرقام الدعم» like every other number
  const wallets = list.filter((c) => c.kind === 'wallet');
  const Row = ({ c }) => (
    <a className="supp" href={c.kind === 'whatsapp' ? wa(c.number) : `tel:${digits(c.number)}`} target={c.kind === 'whatsapp' ? '_blank' : undefined} rel="noopener noreferrer">
      <span className="supk">{c.kind === 'whatsapp' ? t('WhatsApp', 'واتساب') : t('Call', 'اتصال')}</span>
      <span><b>{c.label || (c.kind === 'whatsapp' ? t('Chat with us', 'راسلنا') : t('Call us', 'اتصل بنا'))}</b><span className="small mut" dir="ltr">{c.number}</span></span>
    </a>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 720 }}>
      <h2>{t('Support', 'الدعم')}</h2>
      <p className="mut">{t('Questions about your account, access or payment? Reach the academy team here.', 'لديك سؤال عن حسابك أو الكورسات المتاحة لك أو المصروفات؟ تواصل مع فريق الأكاديمية من هنا.')} <small className="ar" lang="ar" dir="rtl" style={{ display: "block" }}>للتواصل مع فريق الأكاديمية</small></p>
      {!list.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('Support numbers will appear here soon.', 'ستظهر أرقام الدعم هنا قريبًا.')}</p></div>}
      {whats.length > 0 && <><h3>{t('WhatsApp', 'واتساب')}</h3><div className="supps">{whats.map((c) => <Row key={c.id} c={c} />)}</div></>}
      {phones.length > 0 && <><h3>{t('Phone', 'الهاتف')}</h3><div className="supps">{phones.map((c) => <Row key={c.id} c={c} />)}</div></>}
      {instas.length > 0 && <><h3>{t('InstaPay', 'إنستاباي')}</h3>{instas.map((c) => <InstaPayBox key={c.id} target={c.number} label={c.label || ''} />)}</>}
      {wallets.length > 0 && (
        <>
          <h3>{t('Cash wallets', 'محافظ الكاش')}</h3>
          <div className="panel">
            {wallets.map((c) => <p key={c.id} style={{ margin: '0 0 6px' }}>{c.label ? <>{c.label}: </> : null}<b dir="ltr">{c.number}</b></p>)}
            <p className="small mut" style={{ margin: '8px 0 0' }}>{t('After transferring, send the screenshot to the academy on WhatsApp.', 'بعد التحويل أرسل صورة التحويل للأكاديمية على واتساب.')}</p>
          </div>
        </>
      )}
      <p className="small mut" style={{ marginTop: 18 }}>{t('For questions about a lesson, use Questions inside the course.', 'للأسئلة عن درس معين، استخدم صفحة الأسئلة داخل الكورس.')}</p>
    </div></div>
  );
}
