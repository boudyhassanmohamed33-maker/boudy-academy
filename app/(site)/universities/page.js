import Link from 'next/link';
import { requireStudent } from '@/lib/auth';
import { setUniversity, setStudy } from '@/app/actions/student';
import { getT } from '@/lib/lang';
import { sortTracks, facultyLabel, yearLabel, UNI_YEARS, SCHOOL_YEARS } from '@/lib/tracks';
import { activeFaculties, getFaculties } from '@/lib/faculties';
import StudyPick from './StudyPick';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Choose your track' };

// No track yet: Thanaweya Amma, 3rd preparatory or a university.
// A university student can move only to another university (and set faculty / year).
// Thanaweya Amma and preparatory students keep the track the academy approved.
export default async function Universities({ searchParams }) {
  const { sb, profile } = await requireStudent();
  const sp = await searchParams;
  const { t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const facs = await activeFaculties();
  const { data: all } = await sb.from('universities').select('id, name, short, kind, position').order('name');
  const list = sortTracks(all);
  const mine = list.find((u) => u.id === profile.university_id) || null;
  const school = list.find((u) => u.kind === 'school');
  const prep = list.find((u) => u.kind === 'prep');
  const unis = list.filter((u) => u.kind === 'uni');
  const step = sp?.t === 'uni' || mine?.kind === 'uni' ? (sp?.t === 'year' ? 'year' : 'uni') : sp?.t === 'year' ? 'year' : 'track';

  if (mine && mine.kind !== 'uni') {
    return (
      <div className="band"><div className="wrap" style={{ maxWidth: 720 }}>
        <span className="eyebrow">{t('Track', 'المسار')}</span>
        <h2>{mine.kind === 'school' ? t('Thanaweya Amma', 'الثانوية العامة') : t('3rd Preparatory', 'الثالث الإعدادي')}{profile.study_year ? ` · ${yearLabel(profile.study_year, t)}` : ''}</h2>
        <p className="panel">{t('Your track and grade are set by the academy. Please contact support if they need to change.', 'المسار والصف تحددهما الأكاديمية. برجاء التواصل مع الدعم إذا احتجت تغييرهما.')}</p>
        {mine.kind === 'school' && !profile.study_year && (
          <form action={setStudy} className="panel" style={{ display: 'grid', gap: 10 }}>
            <label className="f">{t('Your grade', 'صفك الدراسي')}
              <select name="study_year" required defaultValue="">
                <option value="" disabled>{t('Choose your grade', 'اختر الصف')}</option>
                {SCHOOL_YEARS.map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
              </select></label>
            <button className="btn">{t('Save', 'حفظ')}</button>
          </form>
        )}
        <Link href="/dashboard">{t('‹ Back to home', '‹ العودة للرئيسية')}</Link>
      </div></div>
    );
  }

  return (
    <div className="band">
      <div className="wrap">
        {sp?.no && <p className="err">{t('A university account can move only to another university.', 'حساب الجامعة يمكنه الانتقال إلى جامعة أخرى فقط.')}</p>}
        {step === 'track' && (
          <>
            <span className="eyebrow">{t('Track', 'المسار')}</span>
            <h2>{t('Choose your track', 'اختر مسارك')}</h2>
            <div className="trackcards" style={{ maxWidth: 980 }}>
              <Link href="/universities?t=uni" className="tcard alt">
                <h3>{t('Universities', 'الجامعات')}</h3>
                <p>{t('Choose your university, faculty and year.', 'اختر جامعتك وكليتك وفرقتك.')}</p>
              </Link>
              {school && (
                <form action={setUniversity} style={{ display: 'contents' }}>
                  <button name="university_id" value={school.id} className="tcard" type="submit" style={{ font: 'inherit', textAlign: 'start', cursor: 'pointer' }}>
                    <h3>{t('Thanaweya Amma', 'الثانوية العامة')}</h3>
                    <p>{t('1st, 2nd and 3rd secondary.', 'الأول والثاني والثالث الثانوي.')}</p>
                  </button>
                </form>
              )}
              {prep && (
                <form action={setUniversity} style={{ display: 'contents' }}>
                  <button name="university_id" value={prep.id} className="tcard" type="submit" style={{ font: 'inherit', textAlign: 'start', cursor: 'pointer' }}>
                    <h3>{t('3rd Preparatory', 'الثالث الإعدادي')}</h3>
                    <p>{t('Courses for 3rd preparatory.', 'كورسات الصف الثالث الإعدادي.')}</p>
                  </button>
                </form>
              )}
            </div>
            <p className="small mut" style={{ marginTop: 12 }}>{t('Thanaweya Amma and preparatory tracks cannot be changed later without the academy.', 'لا يمكن تغيير مسار الثانوية العامة أو الإعدادي لاحقًا إلا عن طريق الأكاديمية.')}</p>
          </>
        )}
        {step === 'uni' && (
          <>
            {!mine && <Link className="back" href="/universities" style={{ color: 'var(--mut)' }}>{t('‹ Back', '‹ رجوع')}</Link>}
            <h2>{mine ? t('Move to another university', 'الانتقال إلى جامعة أخرى') : t('Choose your university', 'اختر جامعتك')}</h2>
            <form action={setUniversity} className="unis" style={{ marginTop: 14 }}>
              {unis.map((u) => (
                <button key={u.id} name="university_id" value={u.id} className={`uni ${profile.university_id === u.id ? 'on' : ''}`} type="submit">
                  <span>{u.name}{u.short ? <span className="mut small"> · {u.short}</span> : null}</span>
                </button>
              ))}
              {!unis.length && <p className="mut">{t('No universities have been added yet.', 'لم تُضف أي جامعات بعد.')}</p>}
            </form>
            {mine && (
              <p style={{ marginTop: 16 }}>{t('Faculty and year', 'الكلية والفرقة')}: <b>{[facultyLabel(profile.faculty, t), yearLabel(profile.study_year, t)].filter(Boolean).join(' · ') || t('not set', 'غير محدد')}</b> · <Link href="/universities?t=year">{t('Change', 'تغيير')}</Link></p>
            )}
          </>
        )}
        {step === 'year' && (
          <div style={{ maxWidth: 560 }}>
            <h2>{t('Your faculty and year', 'كليتك وفرقتك')}</h2>
            <form action={setStudy} className="panel" style={{ display: 'grid', gap: 10 }}>
              <StudyPick faculties={facs.map(({ key, name_en, name_ar }) => ({ key, name_en, name_ar }))} years={UNI_YEARS} faculty={profile.faculty || ''} year={profile.study_year || ''} />
              <button className="btn">{t('Save', 'حفظ')}</button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
