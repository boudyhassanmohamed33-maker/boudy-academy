// What a complete student profile needs. Used by the dashboard and the profile page.
export function missingDetails(p, school, lang = 'en', mustUni = false) {
  if (!p || p.role !== 'student') return [];
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  const m = [];
  if (!p.avatar_path) m.push(t('Profile photo', 'الصورة الشخصية'));
  if (!p.phone) m.push(t('Mobile number', 'رقم الهاتف'));
  if (mustUni && !p.must_id) m.push(t('University ID', 'الرقم الجامعي'));
  if (school && !p.guardian_phone) m.push(t('Parent or guardian mobile', 'رقم هاتف ولي الأمر'));
  if (school && !p.school_name) m.push(t('School', 'المدرسة'));
  if (!school && !p.faculty) m.push(t('Faculty', 'الكلية'));
  if (!p.study_year) m.push(school ? t('Grade', 'الصف الدراسي') : t('Academic year', 'الفرقة الدراسية'));
  return m;
}
