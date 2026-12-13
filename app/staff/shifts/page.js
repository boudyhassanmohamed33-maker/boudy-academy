import { requireStaff } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/lang';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import { addShift, deleteShift } from '@/app/actions/shifts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Working hours' };

const DAYS = [['Sunday', 'الأحد'], ['Monday', 'الاثنين'], ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'], ['Friday', 'الجمعة'], ['Saturday', 'السبت']];
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// Cairo time now: day of week and minutes from midnight
function cairoNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const get = (k) => parts.find((p) => p.type === k)?.value;
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { dow, min: Number(get('hour')) * 60 + Number(get('minute')) };
}

export default async function Shifts() {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  const admin = profile.role === 'admin';
  const boss = admin || profile.role === 'manager';
  if (!boss && profile.role !== 'assistant') notFound();
  const [{ data: people }, { data: shifts }] = await Promise.all([
    boss ? sb.from('profiles').select('id, full_name, email, blocked').eq('role', 'assistant').is('removed_at', null).order('full_name') : { data: [{ id: user.id, full_name: profile.full_name, email: profile.email }] },
    sb.from('staff_shifts').select('id, staff_id, dow, start_min, end_min').order('dow').order('start_min'),
  ]);
  const now = cairoNow();
  const of = (id) => (shifts || []).filter((s) => s.staff_id === id);
  const onDuty = (id) => { const l = of(id); return !l.length || l.some((s) => s.dow === now.dow && now.min >= s.start_min && now.min < s.end_min); };
  return (
    <div className="band"><div className="wrap">
      <h2>{t('Working hours', 'مواعيد العمل')}</h2>
      <p className="small mut">{t('Cairo time. A student’s waiting question alerts only the science assistants on duty at that moment (teachers and the admin always). An assistant with no hours set is always on duty.', 'بتوقيت القاهرة. سؤال الطالب المنتظر ينبّه فقط المساعدين العلميين الموجودين في مواعيد عملهم وقتها (المدرسون والمدير دائمًا). المساعد بدون مواعيد يكون متاحًا دائمًا.')}</p>
      {!people?.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('No science assistants yet. Add one from the Team page.', 'لا يوجد مساعدون علميون بعد. أضف مساعدًا من صفحة الفريق.')}</p></div>}
      <div className="stack">
        {(people || []).map((p) => (
          <div className="panel" key={p.id} id={`s-${p.id}`}>
            <h3 style={{ marginTop: 0, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {p.full_name || p.email}
              {onDuty(p.id) ? <span className="tag openok">{t('On duty now', 'متاح الآن')}</span> : <span className="tag">{t('Off duty now', 'خارج المواعيد الآن')}</span>}
            </h3>
            {!of(p.id).length && <p className="small mut">{t('No hours set: always on duty.', 'لا توجد مواعيد: متاح دائمًا.')}</p>}
            {of(p.id).map((s) => (
              <div className="lcard" key={s.id}>
                <span><b>{t(...DAYS[s.dow])}</b> <span dir="ltr">{clock(s.start_min)} – {clock(s.end_min)}</span></span>
                {admin && <form action={deleteShift}><input type="hidden" name="id" value={s.id} /><ConfirmButton msg={t('Remove these hours?', 'حذف هذه المواعيد؟')}>{t('Remove', 'حذف')}</ConfirmButton></form>}
              </div>
            ))}
            {admin && (
              <ActForm action={addShift} submit={t('Add hours', 'إضافة مواعيد')}>
                <input type="hidden" name="staff_id" value={p.id} />
                <div className="opts" style={{ flexWrap: 'wrap' }}>
                  {DAYS.map((d, i) => <label key={i}><input type="checkbox" name="dow" value={i} />{' '}{t(...d)}</label>)}
                </div>
                <div className="row2">
                  <label className="f">{t('From', 'من')}<input type="time" name="start" required defaultValue="16:00" dir="ltr" /></label>
                  <label className="f">{t('To', 'إلى')}<input type="time" name="end" required defaultValue="22:00" dir="ltr" /></label>
                </div>
              </ActForm>
            )}
          </div>
        ))}
      </div>
    </div></div>
  );
}
