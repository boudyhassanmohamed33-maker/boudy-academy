'use client';
import { useState } from 'react';
import { useT } from '@/components/LangCtx';

// Date + hour + minute in three plain fields (no AM/PM box that browsers leave half filled).
// Sends one hidden value "YYYY-MM-DDTHH:MM" (Cairo time), or '' when the date is empty.
const HOURS = Array.from({ length: 24 }, (_, h) => h);
const MINS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const pad = (n) => String(n).padStart(2, '0');

export default function DateTimePick({ name, defaultValue = '' }) {
  const t = useT();
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(defaultValue || '');
  const [date, setDate] = useState(m ? m[1] : '');
  const [hour, setHour] = useState(m ? Number(m[2]) : 10);
  const [min, setMin] = useState(m ? Number(m[3]) - (Number(m[3]) % 5) : 0);
  const value = date ? `${date}T${pad(hour)}:${pad(min)}` : '';
  const hLabel = (h) => {
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${pad(h)}:00 (${h12} ${h < 12 ? t('AM', 'ص') : t('PM', 'م')})`;
  };
  return (
    <span className="dtpick">
      <input type="hidden" name={name} value={value} />
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t('Date', 'التاريخ')} />
      <select value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label={t('Hour', 'الساعة')} disabled={!date}>
        {HOURS.map((h) => <option key={h} value={h}>{hLabel(h)}</option>)}
      </select>
      <select value={min} onChange={(e) => setMin(Number(e.target.value))} aria-label={t('Minutes', 'الدقائق')} disabled={!date}>
        {MINS.map((x) => <option key={x} value={x}>{pad(x)} {t('min', 'دقيقة')}</option>)}
      </select>
      {date && <button type="button" className="btn ghost sm" onClick={() => setDate('')}>{t('Clear', 'مسح')}</button>}
    </span>
  );
}
