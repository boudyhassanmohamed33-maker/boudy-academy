import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { getT } from '@/lib/lang';
import { addFaculty, saveFaculty } from '@/app/actions/faculties';
import ActForm from '@/components/ActForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Faculties' };

// Faculties inside the universities (Engineering, Computer Science, Science, and any the admin adds).
// A university student sees only the courses of their own faculty (plus courses open to all faculties).
export default async function Faculties() {
  const { lang, t } = await getT();
  const { sb } = await requireAdmin();
  const [{ data: facs }, { data: studs }, { data: subs }] = await Promise.all([
    sb.from('faculties').select('key, name_en, name_ar, position, active').order('position').order('key'),
    sb.from('profiles').select('faculty').eq('role', 'student').not('faculty', 'is', null).is('removed_at', null).limit(20000),
    sb.from('subjects').select('faculty').not('faculty', 'is', null).limit(5000),
  ]);
  const nStud = {}, nSub = {};
  (studs || []).forEach((r) => { nStud[r.faculty] = (nStud[r.faculty] || 0) + 1; });
  (subs || []).forEach((r) => { nSub[r.faculty] = (nSub[r.faculty] || 0) + 1; });
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 860 }}>
      <Link className="back" href="/staff/subjects" style={{ color: 'var(--mut)' }}>{t('‹ Courses', '‹ الكورسات')}</Link>
      <h2>{t('Faculties', 'الكليات')}</h2>
      <p className="small mut" style={{ marginTop: 0 }}>{t('University students choose their faculty when they sign up and see only its courses (and courses set to "All faculties"). Use the faculty chips on Courses and My teaching to move between them.', 'طالب الجامعة يختار كليته عند التسجيل ولا يرى إلا كورساتها (والكورسات المتاحة لكل الكليات). استخدم أزرار الكليات في صفحة الكورسات وصفحة التدريس للتنقل بينها.')}</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {(facs || []).map((f) => (
          <div className="panel" key={f.key}>
            <ActForm action={saveFaculty}>
              <input type="hidden" name="key" value={f.key} />
              <div className="row2">
                <label className="f">{t('Name in English', 'الاسم بالإنجليزية')}<input name="name_en" defaultValue={f.name_en} required maxLength={60} dir="ltr" /></label>
                <label className="f">{t('Name in Arabic', 'الاسم بالعربية')}<input name="name_ar" defaultValue={f.name_ar} required maxLength={60} dir="rtl" /></label>
              </div>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <label className="f" style={{ maxWidth: 120, margin: 0 }}>{t('Order', 'الترتيب')}<input name="position" type="number" min="0" max="999" defaultValue={f.position} /></label>
                <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" name="active" defaultChecked={f.active} />{t('Shown in sign-up', 'تظهر في التسجيل')}</label>
                <span className="small mut"><code dir="ltr">{f.key}</code> · {nStud[f.key] || 0} {t('students', 'طالب')} · {nSub[f.key] || 0} {t('courses', 'كورس')}</span>
                <Link className="small" href={`/staff/subjects?fac=${f.key}`}>{t('Courses ›', 'الكورسات ›')}</Link>
              </div>
            </ActForm>
          </div>
        ))}
        {!facs?.length && <p className="panel mut">{t('The faculties list appears after the database update of this round.', 'تظهر قائمة الكليات بعد تحديث قاعدة البيانات لهذه الجولة.')}</p>}
      </div>
      <div className="panel" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>{t('Add a faculty', 'إضافة كلية')}</h3>
        <ActForm action={addFaculty} submit={t('Add faculty', 'إضافة الكلية')}>
          <div className="row2">
            <label className="f">{t('Name in English', 'الاسم بالإنجليزية')}<input name="name_en" required maxLength={60} dir="ltr" placeholder="Pharmacy" /></label>
            <label className="f">{t('Name in Arabic', 'الاسم بالعربية')}<input name="name_ar" required maxLength={60} dir="rtl" placeholder="الصيدلة" /></label>
          </div>
          <label className="f" style={{ maxWidth: 260 }}>{t('Short code (English, optional)', 'رمز قصير (إنجليزي، اختياري)')}<input name="key" maxLength={20} dir="ltr" placeholder="pharmacy" /></label>
        </ActForm>
      </div>
      <p className="small mut" style={{ marginTop: 10 }}>{lang === 'ar' ? 'لا يمكن حذف كلية مستخدمة؛ يمكنك إخفاؤها من التسجيل.' : 'A faculty in use cannot be deleted; you can hide it from sign-up instead.'}</p>
    </div></div>
  );
}
