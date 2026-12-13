// What a complete student profile needs. Used by the dashboard and the profile page.
export function missingDetails(p, school) {
  if (!p || p.role !== 'student') return [];
  const m = [];
  if (!p.avatar_path) m.push('Profile photo');
  if (!p.phone) m.push('Mobile number');
  if (school && !p.guardian_phone) m.push('Parent or guardian mobile');
  if (!p.school_name) m.push(school ? 'School' : 'Faculty');
  if (!p.grade) m.push(school ? 'Grade' : 'Academic year');
  return m;
}
