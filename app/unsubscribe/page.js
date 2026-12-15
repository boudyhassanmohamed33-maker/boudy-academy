import { supabaseAdmin } from '@/lib/supabase/admin';
import { checkUnsub } from '@/lib/mail';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Stop e-mails', robots: { index: false } };

// The stop link at the bottom of each e-mail. a = announcements to this account; p = exam cards to this student's parent.
// The link carries a signed token, so nobody can stop someone else's e-mails by guessing.
export default async function Unsubscribe({ searchParams }) {
  const sp = await searchParams;
  const k = String(sp?.k || ''); const u = String(sp?.u || ''); const tk = String(sp?.t || '');
  let done = false;
  if (checkUnsub(k, u, tk)) {
    const { error } = await supabaseAdmin().from('profiles').update(k === 'a' ? { email_optout: true } : { parent_optout: true }).eq('id', u);
    done = !error;
  }
  return (
    <main className="band"><div className="wrap" style={{ maxWidth: 560, textAlign: 'center', padding: '40px 16px' }} dir="rtl">
      <img src="/logo-avatar.png" alt="BoUdy Academy" width="72" height="72" style={{ borderRadius: '50%' }} />
      {done ? (
        <>
          <h2>تم إيقاف هذه الرسائل</h2>
          <p className="mut">{k === 'a' ? 'لن تصلك رسائل الإعلانات من أكاديمية BoUdy على هذا البريد.' : 'لن تصل نتائج امتحانات الطالب على هذا البريد. للتغيير تواصل مع الأكاديمية.'}</p>
          <p className="small mut" dir="ltr">You will not get these e-mails any more.</p>
        </>
      ) : (
        <>
          <h2>الرابط غير صالح</h2>
          <p className="mut">افتح الرابط من آخر الرسالة كما هو، أو تواصل مع الأكاديمية.</p>
        </>
      )}
    </div></main>
  );
}
