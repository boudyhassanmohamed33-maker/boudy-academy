import { requireStaff } from '@/lib/auth';
import { notFound } from 'next/navigation';
import { getT } from '@/lib/lang';
import ConfirmButton from '@/components/Confirm';
import { deleteShift } from '@/app/actions/shifts';
import { dayName, clock, cairoNow, onDuty as dutyOf, weekMinutes, hoursText } from '@/lib/shifts';
import ShiftForm from './ShiftForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Working hours' };

export default async function Shifts() {
  const { lang, t } = await getT();
  const { sb, user, profile } = await requireStaff();
  const admin = profile.role === 'admin';
  const boss = admin || profile.role === 'manager';
  if (!boss) notFound();
  const [{ data: people }, { data: shifts }] = await Promise.all([
    boss ? sb.from('profiles').select('id, full_name, email, blocked').eq('role', 'assistant').is('removed_at', null).order('full_name') : { data: [{ id: user.id, full_name: profile.full_name, email: profile.email }] },
    sb.from('staff_shifts').select('id, staff_id, dow, start_min, end_min').order('dow').order('start_min'),
  ]);
  const now = cairoNow();
  const of = (id) => (shifts || []).filter((s) => s.staff_id === id);
  const onDuty = (id) => dutyOf(of(id), now);
  return (
    <div className="band"><div className="wrap">
      <h2>{t('Working hours', 'مواعيد العمل')}</h2>
      <p className="small mut">{t('Cairo time. A science assistant sees and answers student messages only during his hours, and only then gets the alert. Outside them his chat list is empty. An assistant with no hours set can answer at any time. Teachers and the admin always can.', 'بتوقيت القاهرة. المساعد العلمي يشوف رسائل الطلاب ويرد عليها في مواعيده بس، وساعتها بس يوصله التنبيه. بره مواعيده قائمة الرسائل بتكون فاضية. المساعد اللي ملوش مواعيد يقدر يرد في أي وقت. المدرسين والمدير دايمًا.')}</p>
      {!people?.length && <div className="panel"><p className="mut" style={{ margin: 0 }}>{t('No science assistants yet. Add one from the Team page.', 'لا يوجد مساعدون علميون بعد. أضف مساعدًا من صفحة الفريق.')}</p></div>}
      <div className="stack">
        {(people || []).map((p) => (
          <div className="panel" key={p.id} id={`s-${p.id}`}>
            <h3 style={{ marginTop: 0, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {p.full_name || p.email}
              {onDuty(p.id) ? <span className="tag openok">{t('On duty now', 'متاح الآن')}</span> : <span className="tag">{t('Off duty now', 'خارج المواعيد الآن')}</span>}
            </h3>
            {!of(p.id).length ? <p className="small mut">{t('No hours set: can answer at any time.', 'لا توجد مواعيد: يمكنه الرد في أي وقت.')}</p>
              : <p className="small" style={{ margin: '0 0 8px' }}>{t('Total:', 'الإجمالي:')} <b>{hoursText(weekMinutes(of(p.id)), t)}</b> {t('a week', 'في الأسبوع')}</p>}
            {of(p.id).map((s) => (
              <div className="lcard" key={s.id}>
                <span><b>{dayName(s.dow, t)}</b> <span dir="ltr">{clock(s.start_min)} – {clock(s.end_min)}</span> <span className="small mut">({hoursText(s.end_min - s.start_min, t)})</span></span>
                {admin && <form action={deleteShift}><input type="hidden" name="id" value={s.id} /><ConfirmButton msg={t('Remove these hours?', 'حذف هذه المواعيد؟')}>{t('Remove', 'حذف')}</ConfirmButton></form>}
              </div>
            ))}
            {admin && <ShiftForm staffId={p.id} />}
          </div>
        ))}
      </div>
    </div></div>
  );
}
