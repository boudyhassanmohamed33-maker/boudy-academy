// Tracks (MUST and other universities, Thanaweya Amma, 3rd preparatory), faculties, years and "packages".
// A student's package = their track + (university faculty and year | school grade). A course belongs to a
// package when its track matches and its faculty / level are empty (= everyone in the track) or match.

// Faculties (tracks inside a university) live in the faculties table so the admin can add more. These three are
// the built-in ones; they are used when the table cannot be read and as the default names.
export const BUILTIN_FACULTIES = [
  { key: 'eng', name_en: 'Engineering', name_ar: 'الهندسة', position: 1, active: true },
  { key: 'cs', name_en: 'Computer Science', name_ar: 'حاسبات ومعلومات', position: 2, active: true },
  { key: 'science', name_en: 'Science', name_ar: 'العلوم', position: 3, active: true },
];
export const FACULTIES = BUILTIN_FACULTIES.map((f) => f.key);
// the last list read from the database on the server (lib/faculties remembers it), so labels show added faculties
let known = BUILTIN_FACULTIES;
export const rememberFaculties = (list) => { if (Array.isArray(list) && list.length) known = list; };
export const facultyKeys = (list) => (Array.isArray(list) && list.length ? list : known).map((f) => f.key);
export const facultyLabel = (f, t, list) => {
  if (!f) return '';
  const row = (Array.isArray(list) && list.length ? list : known).find((x) => x.key === f) || BUILTIN_FACULTIES.find((x) => x.key === f);
  return row ? t(row.name_en || row.name_ar || f, row.name_ar || row.name_en || f) : String(f).toUpperCase();
};

export const UNI_YEARS = ['p', '1', '2', '3', '4'];
export const SCHOOL_YEARS = ['sec1', 'sec2', 'sec3'];
export const yearLabel = (y, t) => ({
  p: t('Preparatory year', 'السنة الإعدادية'),
  1: t('1st year', 'الفرقة الأولى'), 2: t('2nd year', 'الفرقة الثانية'), 3: t('3rd year', 'الفرقة الثالثة'), 4: t('4th year', 'الفرقة الرابعة'),
  sec1: t('1st secondary', 'الأول الثانوي'), sec2: t('2nd secondary', 'الثاني الثانوي'), sec3: t('3rd secondary', 'الثالث الثانوي'),
  prep3: t('3rd preparatory', 'الثالث الإعدادي'),
}[y] || '');

// the levels a course can be limited to, by track kind
export const levelsFor = (kind) => (kind === 'school' ? SCHOOL_YEARS : kind === 'prep' ? [] : UNI_YEARS);

export const trackName = (u, t) => {
  if (!u) return t('No track', 'بلا مسار');
  if (u.kind === 'school') return t('Thanaweya Amma', 'الثانوية العامة');
  if (u.kind === 'prep') return t('3rd Preparatory', 'الثالث الإعدادي');
  return u.name;
};

// MUST first, then Thanaweya Amma, then 3rd prep, then the other universities (by the admin's order, then name)
// Order everywhere: MUST first, then MTI, then Thanaweya Amma / 3rd prep (by their position), then the other
// universities by name. Lists that show universities apart from school keep the same order inside each group.
export const isMust = (u) => /^must$/i.test(String(u?.short || '').trim()) || /^must$|misr university for science/i.test(String(u?.name || '').trim());
const isMti = (u) => /^mti$/i.test(String(u?.short || '').trim()) || /^mti\b|modern university for technology/i.test(String(u?.name || '').trim());
const rankOf = (u) => (u?.kind === 'uni' && isMust(u) ? 0 : u?.kind === 'uni' && isMti(u) ? 1 : 2);
// school tracks: 3rd preparatory always comes before Thanaweya Amma
const kindRank = (u) => (u?.kind === 'prep' ? 0 : u?.kind === 'school' ? 1 : 2);
export const sortTracks = (list) => [...(list || [])].sort((a, b) =>
  rankOf(a) - rankOf(b) || kindRank(a) - kindRank(b) || (a.position ?? 100) - (b.position ?? 100) || String(a.name || '').localeCompare(String(b.name || '')));

// does this course belong to the student's package? Faculty and year are optional for university students:
// a student who has not chosen one sees the courses of every faculty / year of their track.
export function inPackage(s, p) {
  if (!s || !p) return false;
  if (p.university_id && s.university_id && s.university_id !== p.university_id) return false;
  if (s.faculty && p.faculty && s.faculty !== p.faculty) return false;
  if (s.level && p.study_year && s.level !== p.study_year) return false;
  return true;
}

// "MUST · Engineering · 2nd year", "Thanaweya Amma · 3rd secondary"
export function packageText(p, uni, t) {
  return [trackName(uni, t), uni?.kind === 'uni' ? facultyLabel(p?.faculty, t) : '', yearLabel(p?.study_year, t)].filter(Boolean).join(' · ');
}

// what a course is limited to, for team pages
export function courseScope(s, t) {
  return [facultyLabel(s?.faculty, t), yearLabel(s?.level, t)].filter(Boolean).join(' · ');
}
