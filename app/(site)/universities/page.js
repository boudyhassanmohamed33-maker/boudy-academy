import { requireStudent } from '@/lib/auth';
import { setUniversity } from '@/app/actions/student';
import { Wm } from '@/components/Marks';

export const metadata = { title: 'اختار جامعتك' };

export default async function Universities() {
  const { sb, profile } = await requireStudent();
  const { data: unis } = await sb.from('universities').select('id, name, short').order('name');
  return (
    <div className="band wz">
      <Wm style={{ color: 'var(--ink)', opacity: 0.05, width: 380, aspectRatio: '377/340', top: -40, left: -60, transform: 'rotate(-12deg)' }} />
      <div className="wrap">
        <h2>إنت في أنهي جامعة؟</h2>
        <p className="mut">هنعرضلك مواد جامعتك بس. تقدر تغيّرها بعدين من حسابك.</p>
        <form action={setUniversity} className="unis">
          {(unis || []).map((u) => (
            <button key={u.id} name="university_id" value={u.id} className={`uni ${profile.university_id === u.id ? 'on' : ''}`} type="submit">
              <span aria-hidden="true">🎓</span><span>{u.name}{u.short ? <span className="mut small"> · {u.short}</span> : null}</span>
            </button>
          ))}
        </form>
      </div>
    </div>
  );
}
