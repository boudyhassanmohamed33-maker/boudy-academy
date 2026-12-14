import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { homeFor } from '@/lib/roles';
import { getT } from '@/lib/lang';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { Logo } from '@/components/Marks';
import Icon from '@/components/Icon';
import SignupForm from './SignupForm';
import { sortTracks } from '@/lib/tracks';
import { activeFaculties } from '@/lib/faculties';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Create an account' };

// New students: a short welcome on one side, the registration form on the other.
export default async function SignupPage({ searchParams }) {
  const { user, profile } = await getMe();
  if (user) redirect(homeFor(profile));
  const { lang, t } = await getT();
  const sp = await searchParams;
  // university names only (visitors cannot read the table themselves)
  const facs = await activeFaculties();
  const { data: unis } = await supabaseAdmin().from('universities').select('id, name, short, kind, position').eq('kind', 'uni').order('position').order('name');
  const cards = [
    ['video', t('Recorded lessons', 'شروحات مسجلة'), t('Watch any time, as often as you need.', 'شاهد في أي وقت وبالعدد الذي تحتاجه.')],
    ['file', t('PDF notes', 'مذكرات PDF'), t('Notes and model solutions for every lesson.', 'مذكرات وحلول نموذجية لكل درس.')],
    ['exam', t('Online exams', 'اختبارات إلكترونية'), t('Check your level with marked exams.', 'قِس مستواك باختبارات مصححة.')],
    ['headset', t('Academic support', 'دعم أكاديمي'), t('Ask the teaching team about any lesson.', 'اسأل فريق التدريس عن أي درس.')],
    ['chart', t('Track your progress', 'متابعة تقدمك'), t('See what you watched and your results.', 'تابع ما شاهدته ونتائجك.')],
    ['shield', t('Your own account', 'حساب خاص بك'), t('Protected sign-in on your own devices.', 'دخول آمن من أجهزتك الخاصة.')],
  ];
  return (
    <div className="band signup">
      <div className="wrap sgrid">
        <section className="sintro">
          <Logo href="/" kind="full" className="sbig" />
          <h1>{t('Join BoUdy Academy', 'سجّل في BoUdy Academy')}</h1>
          <p className="lead">{t('Create your student account in a minute. Once the academy confirms your enrolment, your courses open on your dashboard.', 'أنشئ حسابك كطالب خلال دقيقة، وبعد تأكيد الأكاديمية لاشتراكك ستظهر الكورسات في لوحتك.')}</p>
          <div className="fcards">
            {cards.map(([ic, h, p]) => (
              <div key={h} className="fcard"><span className="fic"><Icon n={ic} /></span><b>{h}</b><span>{p}</span></div>
            ))}
          </div>
        </section>
        <section className="panel sform">
          <h2>{t('Registration form', 'نموذج التسجيل')}</h2>
          <SignupForm lang={lang} unis={sortTracks(unis)} facs={facs.map(({ key, name_en, name_ar }) => ({ key, name_en, name_ar }))} startTrack={sp?.track} />
        </section>
      </div>
    </div>
  );
}
