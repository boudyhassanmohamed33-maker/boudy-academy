// What a complete student profile needs. Used by the dashboard and the profile page.
export function missingDetails(p, school, lang = 'en') {
  if (!p || p.role !== 'student') return [];
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  const m = [];
  if (!p.avatar_path) m.push(t('Profile photo', 'الصورة الشخصية'));
  if (!p.phone) m.push(t('Mobile number', 'رقم الهاتف'));
  if (school && !p.guardian_phone) m.push(t('Parent or guardian mobile', 'رقم هاتف ولي الأمر'));
  if (!p.school_name) m.push(school ? t('School', 'المدرسة') : t('Faculty', 'الكلية'));
  if (!p.grade) m.push(school ? t('Grade', 'الصف الدراسي') : t('Academic year', 'الفرقة الدراسية'));
  return m;
}
