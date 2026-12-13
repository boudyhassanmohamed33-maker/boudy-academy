import { backToAdmin } from '@/app/actions/testmode';

// Shown on every page while the admin is using a test account
export default function TestBanner({ profile, lang = 'en' }) {
  const ar = lang === 'ar';
  return (
    <div className="testbar" role="status">
      {ar
        ? <span><b>وضع التجربة</b> · أنت ترى الموقع بحساب <b>{profile.full_name || 'تجربة'}</b>. لا يُحسب شيء هنا في الإحصائيات أو المستحقات.</span>
        : <span><b>Test mode</b> · You are viewing the site as <b>{profile.full_name || 'a test account'}</b>. Nothing here counts in stats or pay.</span>}
      <form action={backToAdmin}><button type="submit" className="btn sm dark">{ar ? 'العودة إلى حساب المدير' : 'Back to admin'}</button></form>
    </div>
  );
}
