import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { homeFor } from '@/lib/roles';
import { signOut } from '@/app/actions/auth';
import { getT } from '@/lib/lang';
import { firstWhatsApp, waLink } from '@/lib/support';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Waiting for approval' };

// School and preparatory sign-ups land here until the academy approves (or declines) them.
export default async function Waiting() {
  const { sb, user, profile } = await getMe();
  if (!user) redirect('/login');
  if (!profile || profile.role !== 'student' || !profile.approval || profile.approval === 'approved') redirect(homeFor(profile));
  const { lang, t } = await getT();
  const whats = await firstWhatsApp(sb);
  const rejected = profile.approval === 'rejected';
  const msg = lang === 'ar'
    ? `مرحبًا، سجلت حسابًا في الأكاديمية باسم ${profile.full_name || ''} وأنتظر تفعيله.${profile.student_code ? `\nكود الطالب: ${profile.student_code}` : ''}`
    : `Hello, I signed up at the academy as ${profile.full_name || ''} and I'm waiting for my account to be approved.${profile.student_code ? `\nMy student code: ${profile.student_code}` : ''}`;
  return (
    <div className="band"><div className="wrap auth" style={{ textAlign: 'center' }}>
      <div className="waitmark" aria-hidden="true">{rejected ? '!' : '⏳'}</div>
      <h2>{rejected ? t('Your account was not approved', 'لم تتم الموافقة على حسابك') : t('Your account is waiting for approval', 'حسابك في انتظار الموافقة')}</h2>
      <p className="mut">{rejected
        ? t('Please contact the academy if you think this is a mistake.', 'برجاء التواصل مع الأكاديمية إذا كنت ترى أن هذا خطأ.')
        : t('Thank you for signing up. The academy reviews school and preparatory accounts before they open. You can sign in again later to check.', 'شكرًا لتسجيلك. تراجع الأكاديمية حسابات طلاب المدارس والإعدادي قبل فتحها، ويمكنك تسجيل الدخول لاحقًا للتأكد.')}</p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
        {whats && <a className="btn walock" href={waLink(whats, msg)} target="_blank" rel="noopener noreferrer">{t('Message the academy on WhatsApp', 'راسل الأكاديمية على واتساب')}</a>}
        <form action={signOut}><button className="btn dark">{t('Sign out', 'تسجيل الخروج')}</button></form>
      </div>
    </div></div>
  );
}
