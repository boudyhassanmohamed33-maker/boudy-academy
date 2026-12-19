import { notFound } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { teacherPreview } from '@/app/actions/testmode';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Student view' };

// Round 32: «منظور الطالب». A teacher opens the site as a student of their own courses to try their work
// (lessons, the PDF reader, exams, homework, the game) the way a student sees it. Nothing there counts.
export default async function Preview({ searchParams }) {
  const { user, profile } = await getMe();
  if (!user || profile?.role !== 'teacher' || profile.blocked) notFound();
  const { t } = await getT();
  const sp = await searchParams;
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>
      <h2>{t('Student view', 'منظور الطالب')}</h2>
      <div className="panel">
        <p style={{ marginTop: 0 }}>{t('See your courses exactly as a student sees them: lessons, PDFs with the watermark, exams, homework and the game. You use a test student account of your own that sees only your courses.', 'شوف كورساتك زي ما الطالب بيشوفها بالظبط: الحصص، والملفات بالعلامة المائية، والامتحانات، والواجبات، واللعبة. هتدخل بحساب طالب تجريبي خاص بيك، يشوف كورساتك بس.')}</p>
        <p className="small mut">{t('Nothing you do there counts: it is not in student lists, rankings, streaks, sales or pay. Your test hand-ins and exams show to you marked TEST. Press «Back to my account» in the bar at the top to return.', 'أي حاجة تعملها هناك مش بتتحسب: مش بتظهر في قوائم الطلاب أو الترتيب أو الاستريكات أو المبيعات أو المستحقات. تسليماتك وامتحاناتك التجريبية بتظهر لك بعلامة TEST. ارجع لحسابك من زرار «العودة إلى حسابي» في الشريط اللي فوق.')}</p>
        {sp?.e === 'none' && <p className="err">{t('You have no courses yet.', 'لا توجد كورسات لك بعد.')}</p>}
        {sp?.e === '1' && <p className="err">{t('The student view could not open just now. Please try again.', 'تعذّر فتح منظور الطالب الآن. حاول مرة أخرى.')}</p>}
        <form action={teacherPreview}><button className="btn" type="submit">{t('Open the student view', 'افتح منظور الطالب')}</button></form>
      </div>
    </div></div>
  );
}
