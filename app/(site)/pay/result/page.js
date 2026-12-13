import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { paymentsEnabled } from '@/lib/site';
import { fmtEGP } from '@/lib/util';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Payment result' };

// What the student sees after the Paymob page. The real answer comes from our own records (filled by the webhook).
export default async function PayResult() {
  if (!paymentsEnabled()) notFound();
  const { sb, user } = await requireStudent();
  const { data: pays } = await sb.from('payments').select('id, amount, plan, status, created_at, subjects(name, id)')
    .eq('student_id', user.id).order('created_at', { ascending: false }).limit(1);
  const p = pays?.[0];
  return (
    <div className="band"><div className="wrap auth">
      {!p ? <h2>No payment found</h2> : p.status === 'paid' ? (
        <>
          <h2>Subscription confirmed</h2>
          <p>Your {p.plan === 'term' ? 'term' : 'monthly'} subscription to {p.subjects?.name} is active ({fmtEGP(p.amount)}).</p>
          <Link className="btn" href={`/subjects/${p.subjects?.id}`}>Open course</Link>
        </>
      ) : p.status === 'pending' ? (
        <>
          <h2>Confirming payment</h2>
          <p className="mut">Card and wallet payments are confirmed within seconds. Fawry payments are confirmed after you pay with the reference number.</p>
          <Link className="btn ghost" href="/pay/result">Refresh</Link>
        </>
      ) : (
        <>
          <h2>Payment not completed</h2>
          <p className="mut">You can try again from the course page. If you were charged without a subscription, please contact the academy.</p>
          <Link className="btn" href={`/subjects/${p.subjects?.id}`}>Back to course</Link>
        </>
      )}
    </div></div>
  );
}
