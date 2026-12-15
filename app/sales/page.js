import { redirect } from 'next/navigation';
import { requireSalesArea } from '@/lib/auth';
import { addGroup, addContact, addIdea, deleteSalesItem, decideIdea, addRefCode, deleteRefCode, saveCoupon, couponAction } from '@/app/actions/sales';
import LinkBuilder from './LinkBuilder';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import Ar from '@/components/Ar';
import { cairoDate } from '@/lib/util';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';

const STATUS = { new: ['Waiting', '', 'بانتظار الرد'], approved: ['Approved', 'ok', 'تمت الموافقة'], rejected: ['Not now', 'bad', 'ليس الآن'], done: ['Done', 'ok', 'تم'] };

// Groups, contact numbers and marketing ideas. The sales team sees nothing about students or courses.
export default async function Sales() {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireSalesArea();
  // the Sales section was replaced by "Invite a friend" for the admin and the admin team (older sales accounts still see it)
  if (profile.role !== 'sales') redirect('/staff/invite');
  const admin = profile.role === 'admin';
  const canAdd = admin || profile.role === 'sales' || profile.role === 'manager';
  const who = 'id, full_name';
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ data: groups }, { data: contacts }, { data: ideas }, { data: codes }, { data: coupons }, { data: stats }] = await Promise.all([
    sb.from('sales_groups').select(`id, name, platform, link, members, note, created_at, added_by, by:profiles!sales_groups_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(300),
    sb.from('sales_contacts').select(`id, name, phone, note, created_at, added_by, by:profiles!sales_contacts_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(500),
    sb.from('sales_ideas').select(`id, title, details, status, admin_comment, created_at, added_by, by:profiles!sales_ideas_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(200),
    sb.from('referral_codes').select('code, label, owner_id, created_at, owner:profiles!referral_codes_owner_id_fkey(full_name)').order('created_at', { ascending: false }).limit(300),
    sb.from('coupons').select('code, percent, amount, expires_at, max_uses, uses, active, note, created_at').order('created_at', { ascending: false }).limit(200),
    sb.rpc('campaign_stats', { p_from: since }),
  ]);
  const myCodes = (codes || []).filter((c) => c.owner_id === user.id).map((c) => c.code);
  const now = Date.now();
  const mine = (r) => admin || r.added_by === user.id;
  const Del = ({ what, id }) => (
    <form action={deleteSalesItem}><input type="hidden" name="what" value={what} /><input type="hidden" name="id" value={id} /><ConfirmButton msg={t('Delete this?', 'حذف هذا؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{t('Sales', 'المبيعات')}</h2>
      <p className="small mut">{t('Groups to post in, people to call, and ideas for the admin.', 'مجموعات للنشر فيها، وأشخاص للاتصال بهم، وأفكار للمدير.')} </p>
      <div className="two" style={{ marginBottom: 16 }}>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Share links', 'روابط المشاركة')}</h3>
          <p className="small mut">{t('Make your own code, then share the link. Every visit and every new account from your link is counted below.', 'اعمل الكود الخاص بك ثم شارك الرابط. كل زيارة وكل حساب جديد من رابطك يُحسب بالأسفل.')}</p>
          <LinkBuilder codes={myCodes} />
          {canAdd && (
            <ActForm action={addRefCode} submit={t('Add code', 'إضافة كود')}>
              <div className="row2">
                <label className="f">{t('New code', 'كود جديد')}<input name="code" maxLength={16} required dir="ltr" placeholder="AHMED10" style={{ textTransform: 'uppercase' }} /></label>
                <label className="f">{t('Label', 'وصف')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="label" maxLength={80} /></label>
              </div>
            </ActForm>
          )}
          <div className="tablewrap" style={{ marginTop: 10 }}><table className="acct">
            <thead><tr><th>{t('Code', 'الكود')}</th><th>{t('Owner', 'صاحبه')}</th><th></th></tr></thead>
            <tbody>
              {!codes?.length && <tr><td colSpan={3} className="mut">{t('No codes yet.', 'لا توجد أكواد بعد.')}</td></tr>}
              {(codes || []).map((c) => (
                <tr key={c.code}>
                  <td dir="ltr"><b>{c.code}</b>{c.label && <div className="small mut">{c.label}</div>}</td>
                  <td className="small">{c.owner?.full_name || '—'}</td>
                  <td>{(admin || c.owner_id === user.id) && <form action={deleteRefCode}><input type="hidden" name="code" value={c.code} /><ConfirmButton msg={t('Delete this code? Old links with it stop counting.', 'حذف هذا الكود؟ الروابط القديمة به ستتوقف عن الحساب.')}>{t('Delete', 'حذف')}</ConfirmButton></form>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>
        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('Numbers (last 30 days)', 'الأرقام (آخر 30 يومًا)')}</h3>
            <div className="tablewrap"><table className="acct">
              <thead><tr><th>{t('Code', 'الكود')}</th><th>{t('Campaign', 'الحملة')}</th><th>{t('Visits', 'الزيارات')}</th><th>{t('New accounts', 'حسابات جديدة')}</th></tr></thead>
              <tbody>
                {!stats?.length && <tr><td colSpan={4} className="mut">{t('No visits from shared links yet.', 'لا توجد زيارات من الروابط بعد.')}</td></tr>}
                {(stats || []).map((r, i) => (
                  <tr key={i}><td dir="ltr">{r.ref_code || '—'}</td><td dir="ltr">{r.utm_campaign || '—'}</td><td>{Number(r.visits)}</td><td>{Number(r.signups)}</td></tr>
                ))}
              </tbody>
            </table></div>
            <p className="small mut">{t('New accounts are counted per code (the code is saved when the visitor signs up within 30 days).', 'الحسابات الجديدة تُحسب لكل كود (يُحفظ الكود إذا سجّل الزائر خلال 30 يومًا).')}</p>
          </div>
          <div className="panel" style={{ marginTop: 16 }}>
            <h3 style={{ marginTop: 0 }}>{t('Coupons', 'الكوبونات')}</h3>
            <p className="small mut">{t('Students write the coupon in their WhatsApp message. The admin applies the discount when recording the payment.', 'يكتب الطالب الكوبون في رسالة واتساب، ويطبّق المدير الخصم عند تسجيل الدفع.')}</p>
            {admin && (
              <ActForm action={saveCoupon} submit={t('Add coupon', 'إضافة كوبون')}>
                <div className="row2">
                  <label className="f">{t('Code', 'الكود')}<input name="code" maxLength={16} required dir="ltr" placeholder="RAMADAN20" style={{ textTransform: 'uppercase' }} /></label>
                  <label className="f">{t('Discount', 'الخصم')}
                    <span style={{ display: 'flex', gap: 6 }}>
                      <input name="value" type="number" min="1" step="1" required dir="ltr" placeholder="20" style={{ flex: 1 }} />
                      <select name="type" defaultValue="percent" style={{ width: 'auto', flex: 'none' }} aria-label={t('Discount type', 'نوع الخصم')}><option value="percent">%</option><option value="amount">EGP</option></select>
                    </span></label>
                </div>
                <div className="row2">
                  <label className="f">{t('Last day', 'آخر يوم')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="expires" type="date" dir="ltr" /></label>
                  <label className="f">{t('Max uses', 'أقصى عدد مرات')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="max_uses" type="number" min="1" step="1" dir="ltr" /></label>
                </div>
                <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={200} /></label>
              </ActForm>
            )}
            <div className="tablewrap" style={{ marginTop: 10 }}><table className="acct">
              <thead><tr><th>{t('Code', 'الكود')}</th><th>{t('Discount', 'الخصم')}</th><th>{t('Used', 'مرات الاستخدام')}</th><th>{t('Status', 'الحالة')}</th>{admin && <th></th>}</tr></thead>
              <tbody>
                {!coupons?.length && <tr><td colSpan={admin ? 5 : 4} className="mut">{t('No coupons yet.', 'لا توجد كوبونات بعد.')}</td></tr>}
                {(coupons || []).map((c) => {
                  const expired = c.expires_at && new Date(c.expires_at).getTime() < now;
                  const full = c.max_uses && c.uses >= c.max_uses;
                  const live = c.active && !expired && !full;
                  return (
                    <tr key={c.code}>
                      <td dir="ltr"><b>{c.code}</b>{c.note && <div className="small mut">{c.note}</div>}</td>
                      <td dir="ltr">{c.percent ? `${c.percent}%` : `EGP ${Number(c.amount).toLocaleString('en')}`}</td>
                      <td>{c.uses}{c.max_uses ? ` / ${c.max_uses}` : ''}</td>
                      <td>{live ? <span className="tag openok">{t('Active', 'فعّال')}</span> : <span className="tag lockred">{expired ? t('Expired', 'منتهي') : full ? t('Used up', 'نفد') : t('Off', 'متوقف')}</span>}{c.expires_at && <div className="small mut">{t('until', 'حتى')} {cairoDate(c.expires_at, lang)}</div>}</td>
                      {admin && <td><span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <form action={couponAction}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="what" value="use" /><button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }}>{t('+1 use', '+1 استخدام')}</button></form>
                        <form action={couponAction}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="what" value={c.active ? 'off' : 'on'} /><button className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }}>{c.active ? t('Turn off', 'إيقاف') : t('Turn on', 'تشغيل')}</button></form>
                        <form action={couponAction}><input type="hidden" name="code" value={c.code} /><input type="hidden" name="what" value="delete" /><ConfirmButton msg={t('Delete this coupon?', 'حذف هذا الكوبون؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
                      </span></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>
        </div>
      </div>
      <div className="two">
        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('Marketing ideas', 'أفكار تسويقية')}</h3>
            {canAdd && profile.role !== 'admin' && (
              <ActForm action={addIdea} submit={t('Send idea', 'إرسال الفكرة')}>
                <label className="f">{t('Idea', 'الفكرة')}<input name="title" maxLength={120} required /><Ar>عنوان الفكرة</Ar></label>
                <label className="f">{t('Details', 'التفاصيل')}{' '}<small>{t('Optional', 'اختياري')}</small><textarea name="details" maxLength={3000} rows={3} /><Ar>التفاصيل</Ar></label>
              </ActForm>
            )}
            <div className="reqs" style={{ marginTop: 12 }}>
              {!ideas?.length && <p className="mut">{t('No ideas yet.', 'لا توجد أفكار بعد.')}</p>}
              {(ideas || []).map((i) => (
                <div className="req" key={i.id}>
                  <div className="body">
                    <span className="small mut">{i.by?.full_name || t('Sales team', 'فريق المبيعات')} · {cairoDate(i.created_at, lang)} <span className={`tag ${STATUS[i.status][1]}`}>{lang === 'ar' ? STATUS[i.status][2] : STATUS[i.status][0]}</span></span>
                    <b>{i.title}</b>
                    {i.details && <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{i.details}</span>}
                    {i.admin_comment && <span className="small okmsg" style={{ margin: 0 }}>Admin: {i.admin_comment}</span>}
                    {admin && (
                      <form action={decideIdea} className="reqact" style={{ marginTop: 6 }}>
                        <input type="hidden" name="id" value={i.id} />
                        <input name="admin_comment" maxLength={1000} defaultValue={i.admin_comment || ''} placeholder={t('Your comment', 'تعليقك')} aria-label={t('Your comment', 'تعليقك')} />
                        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button className="btn sm" name="status" value="approved">{t('Approve', 'موافقة')}</button>
                          <button className="btn sm ghost" style={{ color: 'var(--ink)' }} name="status" value="done">{t('Done', 'تم')}</button>
                          <button className="btn sm del" name="status" value="rejected">{t('Not now', 'ليس الآن')}</button>
                        </span>
                      </form>
                    )}
                  </div>
                  {mine(i) && canAdd && <Del what="idea" id={i.id} />}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('Groups', 'المجموعات')}</h3>
            {canAdd && (
              <ActForm action={addGroup} submit={t('Add group', 'إضافة مجموعة')}>
                <div className="row2">
                  <label className="f">{t('Group name', 'اسم المجموعة')}<input name="name" maxLength={120} required /></label>
                  <label className="f">{t('Where', 'المكان')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="platform" maxLength={40} placeholder={t('WhatsApp, Facebook, Telegram…', 'واتساب، فيسبوك، تيليجرام…')} /></label>
                </div>
                <div className="row2">
                  <label className="f">{t('Link', 'الرابط')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="link" type="url" maxLength={300} placeholder="https://" dir="ltr" /></label>
                  <label className="f">{t('Members', 'الأعضاء')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="members" inputMode="numeric" /></label>
                </div>
                <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={300} /></label>
              </ActForm>
            )}
            <div className="tablewrap" style={{ marginTop: 10 }}><table className="acct">
              <thead><tr><th>{t('Group', 'المجموعة')}</th><th>{t('Where', 'المكان')}</th><th>{t('Members', 'الأعضاء')}</th><th>{t('Added by', 'أضافها')}</th><th></th></tr></thead>
              <tbody>
                {!groups?.length && <tr><td colSpan={5} className="mut">{t('No groups yet.', 'لا توجد مجموعات بعد.')}</td></tr>}
                {(groups || []).map((g) => (
                  <tr key={g.id}>
                    <td>{g.link ? <a href={g.link} target="_blank" rel="noopener noreferrer">{g.name}</a> : g.name}{g.note && <div className="small mut">{g.note}</div>}</td>
                    <td>{g.platform || '—'}</td><td>{g.members ?? '—'}</td><td className="small">{g.by?.full_name || '—'}</td>
                    <td>{mine(g) && canAdd && <Del what="group" id={g.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
          <div className="panel" style={{ marginTop: 16 }}>
            <h3 style={{ marginTop: 0 }}>{t('Contacts', 'جهات الاتصال')}</h3>
            {canAdd && (
              <ActForm action={addContact} submit={t('Add contact', 'إضافة جهة اتصال')}>
                <div className="row2">
                  <label className="f">{t('Name', 'الاسم')}<input name="name" maxLength={80} required /></label>
                  <label className="f">{t('Phone', 'الهاتف')}<input name="phone" type="tel" maxLength={20} required placeholder="01xxxxxxxxx" dir="ltr" /></label>
                </div>
                <label className="f">{t('Note', 'ملاحظة')}{' '}<small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={300} /></label>
              </ActForm>
            )}
            <div className="tablewrap" style={{ marginTop: 10 }}><table className="acct">
              <thead><tr><th>{t('Name', 'الاسم')}</th><th>{t('Phone', 'الهاتف')}</th><th>{t('Added by', 'أضافها')}</th><th></th></tr></thead>
              <tbody>
                {!contacts?.length && <tr><td colSpan={4} className="mut">{t('No contacts yet.', 'لا توجد جهات اتصال بعد.')}</td></tr>}
                {(contacts || []).map((c) => (
                  <tr key={c.id}>
                    <td>{c.name}{c.note && <div className="small mut">{c.note}</div>}</td>
                    <td dir="ltr"><a href={`tel:${c.phone.replace(/\s/g, '')}`}>{c.phone}</a></td>
                    <td className="small">{c.by?.full_name || '—'}</td>
                    <td>{mine(c) && canAdd && <Del what="contact" id={c.id} />}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </div>
      </div>
    </div></div>
  );
}
