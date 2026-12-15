import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { homeFor } from '@/lib/roles';
import { signOut } from '@/app/actions/auth';
import { getT } from '@/lib/lang';
import { firstWhatsApp, waLink } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Account on hold' };

// A student who missed a lesson's deadline (after the warning and the grace hours) lands here
// until the staff reopen the account (Students > the student > Reopen the account).
export default async function OnHold() {
  const { sb, user, profile } = await getMe();
  if (!user) redirect('/login');
  if (!profile || profile.role !== 'student' || !profile.late_hold) redirect(homeFor(profile));
  const { lang, t } = await getT();
  const [whats, { data: late }] = await Promise.all([
    firstWhatsApp(sb),
    sb.from('lesson_late').select('lesson_id, held_at, lessons(title, subjects(name))').eq('student_id', user.id).is('cleared_at', null).not('held_at', 'is', null).limit(10),
  ]);
  const msg = lang === 'ar'
    ? `مرحبًا، أنا ولي أمر الطالب/ة ${profile.full_name || ''}${profile.student_code ? ` (كود ${profile.student_code})` : ''}، وأرغب في إعادة فتح الحساب.`
    : `Hello, I am the parent of ${profile.full_name || ''}${profile.student_code ? ` (code ${profile.student_code})` : ''} and I would like to reopen the account.`;
  return (
    <div className="band"><div className="wrap auth" style={{ textAlign: 'center' }}>
      <div className="waitmark" aria-hidden="true">⛔</div>
      <h2>{t('The account is on hold', 'تم إيقاف الحساب مؤقتًا')}</h2>
      <p>{t('A lesson was not watched by its deadline, after a warning.', 'لم تتم مشاهدة حصة في موعدها المحدد رغم التنبيه.')}</p>
      <p className="panel" style={{ fontWeight: 700 }}>{t('A parent must contact the academy to reopen the account.', 'يجب أن يتواصل ولي الأمر مع الأكاديمية لإعادة فتح الحساب.')}</p>
      {(late || []).length > 0 && (
        <ul className="small mut" style={{ textAlign: 'start', display: 'inline-block' }}>
          {late.map((x) => <li key={x.lesson_id}>{x.lessons?.title}{x.lessons?.subjects?.name ? ` · ${x.lessons.subjects.name}` : ''}</li>)}
        </ul>
      )}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
        {whats && <a className="btn walock" href={waLink(whats, msg)} target="_blank" rel="noopener noreferrer">{t('Contact the academy on WhatsApp', 'تواصل مع الأكاديمية على واتساب')}</a>}
        <form action={signOut}><button className="btn dark">{t('Sign out', 'تسجيل الخروج')}</button></form>
      </div>
    </div></div>
  );
}
