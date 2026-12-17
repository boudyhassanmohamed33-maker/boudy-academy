import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { isAdmin, isManager } from '@/lib/roles';
import { getT } from '@/lib/lang';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Invite a friend' };

// «ادعُ صاحبك» for the team (replaces the old Sales area): every student shares his own link,
// and gets streaks when a friend signs up with it and joins a course. The admin sets the number.
export default async function StaffInvite() {
  const { t } = await getT();
  const { sb, user, profile } = await getMe();
  if (!user || !(isAdmin(profile) || isManager(profile))) notFound();
  const admin = isAdmin(profile);
  const [{ data: fs }, { data: rows0, error }] = await Promise.all([
    admin ? sb.from('fun_settings').select('invite_on, invite_streaks').maybeSingle() : { data: null },
    sb.rpc('invite_admin'),
  ]);
  const rows = Array.isArray(rows0) ? rows0 : [];
  const signed = rows.reduce((a, r) => a + (Number(r.signed) || 0), 0);
  const joined = rows.reduce((a, r) => a + (Number(r.joined) || 0), 0);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 960 }}>
      <Link className="back" href="/staff" style={{ color: 'var(--mut)' }}>{t('‹ Dashboard', '‹ لوحة التحكم')}</Link>
      <h2>{t('Invite a friend', 'ادعُ صاحبك')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Every student has a page «Invite a friend» with their own link. A friend who opens the link and signs up is saved as their friend. Signing up alone gives nothing: the moment that friend\'s first course is opened, the inviter gets the streaks automatically, once per friend. The page shows the top inviters to every student. Nothing is paid in money, and you decide the prize through the streaks shop.',
        'لكل طالب صفحة «ادعُ صاحبك» فيها رابطه الخاص. الصديق الذي يفتح الرابط ويسجّل يُحفظ باسمه. التسجيل وحده لا يعطي شيئًا: في اللحظة التي يُفتح فيها أول كورس لهذا الصديق يحصل صاحب الدعوة على الاستريكات تلقائيًا، مرة واحدة لكل صديق. وتظهر للطلاب قائمة أكثر من دعا أصحابه. لا يوجد أي مقابل مالي، والجوائز من متجر الاستريكات.')}</p>
      {admin && (
        <p className="small">
          {fs ? <>{fs.invite_on ? t('Invitations are on', 'الدعوات مفعّلة') : t('Invitations are off', 'الدعوات متوقفة')} · 🔥 {fs.invite_streaks ?? 20} · </> : null}
          <Link href="/staff/game-settings">⚙️ {t('Change on the Game settings page ›', 'التعديل من صفحة إعدادات اللعبة ›')}</Link>
        </p>
      )}
      <div className="funstats">
        <div><b>{rows.length}</b><span>{t('Students who invited', 'طلاب دعوا أصحابهم')}</span></div>
        <div><b>{signed}</b><span>{t('Friends who signed up', 'أصدقاء سجّلوا')}</span></div>
        <div><b>{joined}</b><span>{t('Joined a course', 'اشتركوا في كورس')}</span></div>
      </div>
      {error ? <p className="err">{t('This list is not ready yet. Run the round 28 SQL file first.', 'هذه القائمة غير جاهزة بعد. شغّل ملف SQL الخاص بالتحديث 28 أولًا.')}</p>
        : !rows.length ? <p className="panel mut">{t('No invitations yet.', 'لا توجد دعوات بعد.')}</p> : (
        <div style={{ overflowX: 'auto' }}><table className="acct"><thead><tr>
          <th>{t('Student', 'الطالب')}</th><th>{t('Code', 'الكود')}</th><th>{t('Phone', 'الهاتف')}</th><th>{t('Signed up', 'سجّلوا')}</th><th>{t('Joined', 'اشتركوا')}</th><th>🔥</th>
        </tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td><Link href={`/staff/students/${r.id}`} dir="auto">{r.name || '—'}</Link></td>
              <td><code dir="ltr">{r.code}</code></td>
              <td dir="ltr">{r.phone || '—'}</td>
              <td>{Number(r.signed) || 0}</td>
              <td><b>{Number(r.joined) || 0}</b></td>
              <td>{Number(r.streaks) || 0}</td>
            </tr>
          ))}
        </tbody></table></div>
      )}
    </div></div>
  );
}
