import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { homeFor } from '@/lib/roles';
import { Wm } from '@/components/Marks';
import { getT } from '@/lib/lang';

const I = {
  cap: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M22 10 12 5 2 10l10 5 10-5Z" /><path d="M6 12v5c3 2 9 2 12 0v-5" /></svg>,
  uni: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10M2 10 12 3l10 7Z" /></svg>,
  book: <svg className="i" viewBox="0 0 24 24" style={{ width: 28, height: 28 }}><path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 21V5M8 7h7" /></svg>,
  arr: <svg className="i" viewBox="0 0 24 24" style={{ width: 18, height: 18 }}><path d="M5 12h14M13 6l6 6-6 6" /></svg>,
};

export default async function Home() {
  const { profile } = await getMe();
  if (profile) redirect(homeFor(profile));
  const { t } = await getT();
  return (
    <>
      <section className="band lhero wz">
        <Wm style={{ color: '#fff', opacity: 0.05, width: 'min(620px,80vw)', aspectRatio: '377/340', left: -120, bottom: -140, transform: 'rotate(-12deg)' }} />
        <div className="wrap grid2">
          <div>
            <span className="eyebrow">BoUdy Academy</span>
            <h1>{t('Learn with structure.', 'تعلّم بنظام.')} <em>{t('Study with confidence.', 'وذاكر بثقة.')}</em></h1>
            <p className="htag">{t('Revisions the exam never goes beyond', 'مراجعات مبيخرجش عنها الامتحان')}</p>
            <p>{t('Complete recorded lessons, notes and model solutions, midterm, quiz and final revisions, and direct support from the teaching team.', 'شروحات مسجلة كاملة، ومذكرات وحلول نموذجية، ومراجعات الميدترم والكويز والفاينال، ودعم مباشر من فريق التدريس.')}</p>
            <div className="acts">
              <Link className="btn big" href="/signup">{t('Create an account', 'أنشئ حسابك')}</Link>
              <Link className="btn big ghost" href="/offer">{t('What we offer', 'ماذا نقدم')}</Link>
              <Link className="btn big ghost" href="/quest">🎮 {t('Play BoUdy Quest for free', 'العب تحدّي BoUdy مجانًا')}</Link>
            </div>
          </div>
          <div className="art">
            <span className="ring" aria-hidden="true" />
            <div className="card"><img src="/logo-avatar.png" alt="BoUdy Academy" style={{ width: '100%', display: 'block' }} /></div>
          </div>
        </div>
      </section>

      <section className="band" style={{ background: 'var(--soft)' }} id="tracks">
        <div className="wrap">
          <span className="eyebrow">{t('Choose your track', 'اختر مسارك')}</span>
          <h2>{t('Three programmes, one academy', 'ثلاثة برامج في أكاديمية واحدة')}</h2>
          <div className="trackcards">
            <Link className="tcard alt" href="/signup?track=uni">
              <span className="tic">{I.uni}</span>
              <h3>{t('Universities', 'الجامعات')}</h3>
              <p>{t('University courses, organised by your university, faculty and year.', 'مواد الجامعة، مرتبة حسب جامعتك وكليتك وفرقتك.')}</p>
              <span className="go">{t('Register for Universities', 'سجّل في الجامعات')} {I.arr}</span>
            </Link>
            <Link className="tcard" href="/signup?track=school">
              <span className="tic">{I.cap}</span>
              <h3>{t('Thanaweya Amma', 'الثانوية العامة')}</h3>
              <p>{t('1st, 2nd and 3rd secondary subjects, taught lesson by lesson.', 'مواد الأول والثاني والثالث الثانوي، درسًا بدرس.')}</p>
              <span className="go">{t('Register for Thanaweya Amma', 'سجّل في الثانوية العامة')} {I.arr}</span>
            </Link>
            <Link className="tcard" href="/signup?track=prep">
              <span className="tic">{I.book}</span>
              <h3>{t('3rd Preparatory', 'الثالث الإعدادي')}</h3>
              <p>{t('Third preparatory subjects, ready for the final exam.', 'مواد الصف الثالث الإعدادي، استعدادًا لامتحان آخر العام.')}</p>
              <span className="go">{t('Register for 3rd Preparatory', 'سجّل في الثالث الإعدادي')} {I.arr}</span>
            </Link>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <span className="eyebrow">{t('How to join', 'طريقة الاشتراك')}</span>
          <h2>{t('Three steps', 'ثلاث خطوات')}</h2>
          <div className="how">
            <div><b>{t('Create your account', 'أنشئ حسابك')}</b><span>{t('Your name, mobile number and email.', 'اسمك ورقم هاتفك وبريدك الإلكتروني.')}</span></div>
            <div><b>{t('Choose your track', 'اختر مسارك')}</b><span>{t('Your university, Thanaweya Amma or 3rd preparatory.', 'جامعتك أو الثانوية العامة أو الثالث الإعدادي.')}</span></div>
            <div><b>{t('Get access', 'ابدأ المذاكرة')}</b><span>{t('Your courses open once the academy approves your enrolment.', 'تُفتح الكورسات بعد موافقة الأكاديمية على اشتراكك.')}</span></div>
          </div>
        </div>
      </section>
    </>
  );
}
