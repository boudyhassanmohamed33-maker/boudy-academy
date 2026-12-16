// Working hours of the science assistants (Cairo time). Shared by the working-hours page and the assistant's home.
export const DAYS = [['Sunday', 'الأحد'], ['Monday', 'الاثنين'], ['Tuesday', 'الثلاثاء'], ['Wednesday', 'الأربعاء'], ['Thursday', 'الخميس'], ['Friday', 'الجمعة'], ['Saturday', 'السبت']];
// only well-formed rows count (day 0-6, start before end)
export const validShifts = (list) => (list || []).filter((s) => Number.isInteger(s?.dow) && s.dow >= 0 && s.dow <= 6 && Number.isFinite(s.start_min) && Number.isFinite(s.end_min) && s.end_min > s.start_min);
export const dayName = (dow, t) => (DAYS[dow] ? t(...DAYS[dow]) : '');
export const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

// hours as "6 h" or "6 h 30 min"
export const hoursText = (mins, t) => {
  const h = Math.floor(mins / 60), m = mins % 60;
  return [h ? `${h} ${t('h', 'ساعة')}` : '', m ? `${m} ${t('min', 'دقيقة')}` : ''].filter(Boolean).join(' ') || `0 ${t('h', 'ساعة')}`;
};

// Cairo time now: day of week (0 = Sunday) and minutes from midnight
export function cairoNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (k) => parts.find((p) => p.type === k)?.value;
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { dow, min: Number(get('hour')) * 60 + Number(get('minute')) };
}

// A team member with no hours set is always on duty
export const onDuty = (list, now = cairoNow()) =>
  !validShifts(list).length || validShifts(list).some((s) => s.dow === now.dow && now.min >= s.start_min && now.min < s.end_min);

export const weekMinutes = (list) => validShifts(list).reduce((n, s) => n + (s.end_min - s.start_min), 0);

// the next shift that starts after now (within the coming week), or null
export function nextShift(list, now = cairoNow()) {
  let best = null;
  for (const s of validShifts(list)) {
    let ahead = (s.dow - now.dow + 7) % 7 * 1440 + s.start_min - now.min;
    if (ahead <= 0) ahead += 7 * 1440;
    if (!best || ahead < best.ahead) best = { ...s, ahead };
  }
  return best;
}
