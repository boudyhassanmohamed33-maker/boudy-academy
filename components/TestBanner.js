import { backToAdmin } from '@/app/actions/testmode';

// Shown on every page while the admin uses a test account, or a teacher uses «منظور الطالب» (round 32)
export default function TestBanner({ profile, lang = 'en' }) {
  const ar = lang === 'ar';
  return (
    <div className="testbar" role="status">
      {ar
        ? <span><b>وضع التجربة</b> · أنت ترى الموقع بحساب <b>{profile.full_name || 'تجربة'}</b>. لا يُحسب شيء هنا في الإحصائيات أو المستحقات.</span>
        : <span><b>Test mode</b> · You are viewing the site as <b>{profile.full_name || 'a test account'}</b>. Nothing here counts in stats or pay.</span>}
      <form action={backToAdmin}><button type="submit" className="btn sm dark">{ar ? 'العودة إلى حسابي' : 'Back to my account'}</button></form>
    </div>
  );
}
