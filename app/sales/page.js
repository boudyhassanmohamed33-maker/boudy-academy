import { requireSalesArea } from '@/lib/auth';
import { addGroup, addContact, addIdea, deleteSalesItem, decideIdea } from '@/app/actions/sales';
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
  const admin = profile.role === 'admin';
  const canAdd = admin || profile.role === 'sales';
  const who = 'id, full_name';
  const [{ data: groups }, { data: contacts }, { data: ideas }] = await Promise.all([
    sb.from('sales_groups').select(`id, name, platform, link, members, note, created_at, added_by, by:profiles!sales_groups_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(300),
    sb.from('sales_contacts').select(`id, name, phone, note, created_at, added_by, by:profiles!sales_contacts_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(500),
    sb.from('sales_ideas').select(`id, title, details, status, admin_comment, created_at, added_by, by:profiles!sales_ideas_added_by_fkey(${who})`).order('created_at', { ascending: false }).limit(200),
  ]);
  const mine = (r) => admin || r.added_by === user.id;
  const Del = ({ what, id }) => (
    <form action={deleteSalesItem}><input type="hidden" name="what" value={what} /><input type="hidden" name="id" value={id} /><ConfirmButton msg={t('Delete this?', 'حذف هذا؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
  );
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 'none' }}>
      <h2>{t('Sales', 'المبيعات')}</h2>
      <p className="small mut">{t('Groups to post in, people to call, and ideas for the admin.', 'مجموعات للنشر فيها، وأشخاص للاتصال بهم، وأفكار للمدير.')} {profile.role === 'manager' ? t('You can look; only the sales team and the admin add here.', 'يمكنك الاطلاع فقط، والإضافة من فريق المبيعات والمدير.') : ''}</p>
      <div className="two">
        <div>
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('Marketing ideas', 'أفكار تسويقية')}</h3>
            {canAdd && profile.role === 'sales' && (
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
