import Ar from '@/components/Ar';
import { requireAdmin } from '@/lib/auth';
import { addUniversity, deleteUniversity } from '@/app/actions/staff';
import ConfirmButton from '@/components/Confirm';
import { getT } from '@/lib/lang';
import { trackName, sortTracks } from '@/lib/tracks';

export default async function Unis() {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const { data: unis } = await sb.from('universities').select('id, name, short, kind, position, subjects(count)').order('position').order('name');
  return (
    <div className="band"><div className="wrap two">
      <form action={addUniversity} className="panel">
        <h2>{t('New university', 'جامعة جديدة')}</h2>
                <label className="f">{t('Name', 'الاسم')}<input name="name" required /><Ar>اسم الجامعة</Ar></label>
        <label className="f">{t('Short name', 'الاسم المختصر')}{' '}<small>{t('optional', 'اختياري')}</small><input name="short" dir="ltr" /><Ar>اختصار (اختياري)</Ar></label>
        <button className="btn">{t('Add', 'إضافة')}</button>
      </form>
      <div className="cards">
        {sortTracks(unis).map((u) => (
          <div className="ci" key={u.id}>
            <span><b>{trackName(u, t)}</b> <span className="small mut">{u.short ? `${u.short} · ` : ''}{u.subjects?.[0]?.count || 0} {t('courses', 'كورس')}</span></span>
            {u.kind === 'uni' && <form action={deleteUniversity}><input type="hidden" name="id" value={u.id} /><ConfirmButton msg={t('Deleting this university removes all its courses. Continue?', 'حذف هذه الجامعة يحذف كل كورساتها. هل تريد المتابعة؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>}
          </div>
        ))}
      </div>
    </div></div>
  );
}
