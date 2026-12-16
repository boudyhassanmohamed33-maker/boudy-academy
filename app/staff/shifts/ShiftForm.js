'use client';
import { useState } from 'react';
import ActForm from '@/components/ActForm';
import { useT } from '@/components/LangCtx';
import { DAYS, hoursText } from '@/lib/shifts';
import { addShift } from '@/app/actions/shifts';

const mins = (v) => { const m = /^(\d{1,2}):(\d{2})$/.exec(v || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const PRESETS = [
  ['Every day', 'كل يوم', [0, 1, 2, 3, 4, 5, 6]],
  ['Sunday to Thursday', 'الأحد إلى الخميس', [0, 1, 2, 3, 4]],
  ['Saturday to Thursday', 'السبت إلى الخميس', [6, 0, 1, 2, 3, 4]],
  ['Clear', 'مسح', []],
];

// The admin adds one block of hours to a scientific team member: which days, from when to when.
// It shows how many hours that is per day and per week before saving.
export default function ShiftForm({ staffId }) {
  const t = useT();
  const [days, setDays] = useState([]);
  const [from, setFrom] = useState('16:00');
  const [to, setTo] = useState('22:00');
  const a = mins(from), b = mins(to);
  const per = a == null || b == null || a === b ? 0 : (b > a ? b - a : 1440 - a + b);
  const toggle = (d) => setDays((l) => (l.includes(d) ? l.filter((x) => x !== d) : [...l, d]));
  return (
    <ActForm action={addShift} submit={t('Add these hours', 'إضافة هذه المواعيد')}>
      <input type="hidden" name="staff_id" value={staffId} />
      <p className="small" style={{ margin: '4px 0' }}><b>{t('1. Days', '١. الأيام')}</b></p>
      <div className="opts" style={{ flexWrap: 'wrap' }}>
        {DAYS.map((d, i) => (
          <label key={i}><input type="checkbox" name="dow" value={i} checked={days.includes(i)} onChange={() => toggle(i)} />{' '}{t(...d)}</label>
        ))}
      </div>
      <p className="small" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '4px 0 8px' }}>
        {PRESETS.map(([en, ar, l]) => <button key={en} type="button" className="linkbtn" onClick={() => setDays(l)}>{t(en, ar)}</button>)}
      </p>
      <p className="small" style={{ margin: '4px 0' }}><b>{t('2. Time (Cairo)', '٢. الوقت (بتوقيت القاهرة)')}</b></p>
      <div className="row2">
        <label className="f">{t('From', 'من')}<input type="time" name="start" required value={from} onChange={(e) => setFrom(e.target.value)} dir="ltr" /></label>
        <label className="f">{t('To', 'إلى')}<input type="time" name="end" required value={to} onChange={(e) => setTo(e.target.value)} dir="ltr" /></label>
      </div>
      <p className="small mut" style={{ margin: '6px 0' }}>
        {per ? <>{t('That is', 'يعني')} <b>{hoursText(per, t)}</b> {t('a day', 'في اليوم')}{days.length ? <>, <b>{hoursText(per * days.length, t)}</b> {t('a week', 'في الأسبوع')}</> : null}{b != null && a != null && b < a ? t(' (ends after midnight)', ' (ينتهي بعد منتصف الليل)') : ''}.</>
          : t('Choose a start and an end time.', 'اختر وقت البداية والنهاية.')}
      </p>
    </ActForm>
  );
}
