import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { fmtEGP } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'نتيجة الدفع' };

// What the student sees after the Paymob page. The real answer comes from our own records (filled by the webhook).
export default async function PayResult() {
  if (!paymentsEnabled()) notFound();
  const { sb, user } = await requireStudent();
  const { data: pays } = await sb.from('payments').select('id, amount, plan, status, created_at, subjects(name, id)')
    .eq('student_id', user.id).order('created_at', { ascending: false }).limit(1);
  const p = pays?.[0];
  return (
    <div className="band"><div className="wrap auth">
      {!p ? <h2>مفيش عملية دفع</h2> : p.status === 'paid' ? (
        <>
          <h2>تم الاشتراك</h2>
          <p>اتفعّل اشتراكك في {p.subjects?.name} ({p.plan === 'term' ? 'ترم' : 'شهر'}) بمبلغ {fmtEGP(p.amount)}.</p>
          <Link className="btn" href={`/subjects/${p.subjects?.id}`}>افتح المادة</Link>
        </>
      ) : p.status === 'pending' ? (
        <>
          <h2>بنأكد الدفع</h2>
          <p className="mut">لو دفعت بالكارت أو المحفظة هيتفعّل خلال ثواني. لو اخترت فوري، ادفع بالرقم المرجعي في أي فرع وهيتفعّل لوحده بعد الدفع.</p>
          <Link className="btn ghost" href="/pay/result">حدّث الصفحة</Link>
        </>
      ) : (
        <>
          <h2>الدفع ما تمّش</h2>
          <p className="mut">تقدر تجرّب تاني من صفحة المادة. لو اتخصم منك مبلغ ومافيش اشتراك، كلّم الإدارة.</p>
          <Link className="btn" href={`/subjects/${p.subjects?.id}`}>رجوع للمادة</Link>
        </>
      )}
    </div></div>
  );
}
