import { backToAdmin } from '@/app/actions/testmode';

// Shown on every page while the admin is using a test account
export default function TestBanner({ profile }) {
  return (
    <div className="testbar" lang="en" dir="ltr" role="status">
      <span><b>Test mode</b> · You are viewing the site as <b>{profile.full_name || 'a test account'}</b>. Nothing here counts in stats or pay.</span>
      <form action={backToAdmin}><button type="submit" className="btn sm dark">Back to admin</button></form>
    </div>
  );
}
