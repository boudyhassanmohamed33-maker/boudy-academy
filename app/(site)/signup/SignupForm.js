'use client';
import { useActionState, useRef, useState, startTransition } from 'react';
import Link from 'next/link';
import { signUp } from '@/app/actions/auth';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import { pick } from '@/lib/i18n';

const GOV = ['Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Sharqia', 'Dakahlia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Port Said', 'Ismailia', 'Suez', 'Faiyum', 'Beni Suef', 'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea', 'New Valley', 'Matrouh', 'North Sinai', 'South Sinai'];
const GOV_AR = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء'];

// shrink the chosen photo to a 512 px square JPEG before sending
async function squareJpeg(file) {
  const img = await createImageBitmap(file);
  const s = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 512, 512);
  return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

function F({ label, ar, icon, children, req }) {
  return (
    <label className="f">
      <span>{label}{req && <span className="req"> *</span>}</span>
      <span className="ifield">{icon && <Icon n={icon} />}{children}</span>
      {ar && <Ar>{ar}</Ar>}
    </label>
  );
}

export default function SignupForm({ lang, unis, startTrack }) {
  const t = pick(lang);
  const [st, act, pending] = useActionState(signUp, null);
  const [track, setTrack] = useState(['school', 'prep', 'uni'].includes(startTrack) ? startTrack : '');
  const [faculty, setFaculty] = useState('');
  const young = track === 'school' || track === 'prep';
  const [show, setShow] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const fileRef = useRef(null);
  const onPhoto = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try { const b = await squareJpeg(f); setPhoto(b); setPreview(URL.createObjectURL(b)); } catch { setPhoto(null); setPreview(''); }
  };
  const onSubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete('photo_pick');
    if (photo) fd.set('photo', photo, 'photo.jpg');
    startTransition(() => act(fd));
  };
  const pw = show ? 'text' : 'password';
  const Eye = () => (
    <button type="button" className="eyebtn" onClick={() => setShow(!show)} aria-label={show ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}><Icon n={show ? 'eyeoff' : 'eye'} /></button>
  );
  if (st?.ok) return <p className="okmsg" role="status">{st.ok}</p>;
  return (
    <form onSubmit={onSubmit} className="sfields" noValidate={false}>
      <fieldset className="trackpick">
        <legend>{t('I am a student in', 'أنا طالب في')}<span className="req"> *</span></legend>
        <label className={track === 'school' ? 'on' : ''}><input type="radio" name="track" value="school" checked={track === 'school'} onChange={() => setTrack('school')} required /><Icon n="school" /><span><b>{t('Thanaweya Amma', 'الثانوية العامة')}</b>{lang !== 'ar' && <small lang="ar">ثانوية عامة</small>}</span></label>
        <label className={track === 'prep' ? 'on' : ''}><input type="radio" name="track" value="prep" checked={track === 'prep'} onChange={() => setTrack('prep')} /><Icon n="book" /><span><b>{t('3rd Preparatory', 'الصف الثالث الإعدادي')}</b>{lang !== 'ar' && <small lang="ar">ثالثة إعدادي</small>}</span></label>
        <label className={track === 'uni' ? 'on' : ''}><input type="radio" name="track" value="uni" checked={track === 'uni'} onChange={() => setTrack('uni')} /><Icon n="cap" /><span><b>{t('University', 'الجامعة')}</b>{lang !== 'ar' && <small lang="ar">جامعة</small>}</span></label>
      </fieldset>

      <F label={t('Full name', 'الاسم بالكامل')} ar={t('اسم الطالب بالكامل', '')} icon="user" req>
        <input name="full_name" autoComplete="name" maxLength={80} required placeholder={t('Your full name', 'اكتب اسمك بالكامل')} />
      </F>

      {track === 'school' && (
        <div className="row2">
          <label className="f"><span>{t('Grade', 'الصف الدراسي')}<span className="req"> *</span></span>
            <span className="ifield"><Icon n="layers" /><select name="study_year" required defaultValue="">
              <option value="" disabled>{t('Choose your grade', 'اختر الصف')}</option>
              <option value="sec1">{t('1st secondary', 'الصف الأول الثانوي')}</option>
              <option value="sec2">{t('2nd secondary', 'الصف الثاني الثانوي')}</option>
              <option value="sec3">{t('3rd secondary', 'الصف الثالث الثانوي')}</option>
            </select></span>{lang !== 'ar' && <Ar>الصف الدراسي</Ar>}</label>
          <F label={t('School', 'المدرسة')} ar={t('اسم المدرسة', '')} icon="school">
            <input name="school_name" maxLength={120} placeholder={t('School name', 'اسم المدرسة')} />
          </F>
        </div>
      )}
      {track === 'prep' && (
        <F label={t('School', 'المدرسة')} ar={t('اسم المدرسة', '')} icon="school">
          <input name="school_name" maxLength={120} placeholder={t('School name', 'اسم المدرسة')} />
        </F>
      )}
      {track === 'uni' && (
        <div className="row2">
          <label className="f"><span>{t('University', 'الجامعة')}<span className="req"> *</span></span>
            <span className="ifield"><Icon n="cap" /><select name="university_id" required defaultValue="">
              <option value="" disabled>{t('Choose your university', 'اختر الجامعة')}</option>
              {unis.map((u) => <option key={u.id} value={u.id}>{u.name}{u.short ? ` (${u.short})` : ''}</option>)}
            </select></span>{lang !== 'ar' && <Ar>اختر جامعتك</Ar>}</label>
          <label className="f"><span>{t('Faculty', 'الكلية')} <small className="mut">{t('(optional)', '(اختياري)')}</small></span>
            <span className="ifield"><Icon n="school" /><select name="faculty" value={faculty} onChange={(e) => setFaculty(e.target.value)}>
              <option value="">{t('Choose your faculty', 'اختر الكلية')}</option>
              <option value="cs">{t('Computer Science', 'حاسبات ومعلومات')}</option>
              <option value="eng">{t('Engineering', 'الهندسة')}</option>
              <option value="science">{t('Science', 'العلوم')}</option>
            </select></span>{lang !== 'ar' && <Ar>الكلية (اختياري)</Ar>}</label>
        </div>
      )}
      {track === 'uni' && (
        <label className="f"><span>{t('Year', 'الفرقة')} <small className="mut">{t('(optional)', '(اختياري)')}</small></span>
          <span className="ifield"><Icon n="layers" /><select name="study_year" defaultValue="" key={faculty}>
            <option value="">{t('Choose your year', 'اختر الفرقة')}</option>
            {faculty === 'eng' && <option value="p">{t('Preparatory year', 'الإعدادي')}</option>}
            <option value="1">{t('1st year', 'الفرقة الأولى')}</option>
            <option value="2">{t('2nd year', 'الفرقة الثانية')}</option>
            <option value="3">{t('3rd year', 'الفرقة الثالثة')}</option>
            <option value="4">{t('4th year', 'الفرقة الرابعة')}</option>
          </select></span>{lang !== 'ar' && <Ar>الفرقة (اختياري)</Ar>}</label>
      )}
      {young && (
        <p className="small mut" style={{ margin: 0 }}>{t('School and preparatory accounts are reviewed by the academy before they open. You will see a waiting message until then.', 'حسابات طلاب المدارس والإعدادي تراجعها الأكاديمية قبل فتحها، وستظهر لك رسالة انتظار حتى يتم ذلك.')}</p>
      )}

      <div className="row2">
        <F label={t('Email', 'البريد الإلكتروني')} ar={t('البريد الإلكتروني', '')} icon="mail" req>
          <input name="email" type="email" dir="ltr" autoComplete="email" required placeholder="name@example.com" />
        </F>
        <label className="f"><span>{t('Mobile number', 'رقم هاتف الطالب')}<span className="req"> *</span></span>
          <span className="ifield phone"><span className="pre" dir="ltr">🇪🇬 +20</span><input name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="01xxxxxxxxx" required /></span>
          {lang !== 'ar' && <Ar>رقم الهاتف، لا يمكن تغييره بعد التسجيل</Ar>}</label>
      </div>

      <F label={t('City / governorate', 'المحافظة / المدينة')} ar={t('المحافظة', '')} icon="pin">
        <input name="city" list="govs" maxLength={60} placeholder={t('e.g. Cairo', 'مثال: القاهرة')} />
        <datalist id="govs">{(lang === 'ar' ? GOV_AR : GOV).map((g) => <option key={g} value={g} />)}</datalist>
      </F>

      {young && (
        <div className="row2 sguard">
          <F label={t('Parent or guardian name', 'اسم ولي الأمر')} ar={t('اسم ولي الأمر', '')} icon="user">
            <input name="guardian_name" maxLength={80} placeholder={t('Name', 'الاسم')} />
          </F>
          <label className="f"><span>{t('Parent or guardian mobile', 'رقم هاتف ولي الأمر')}<span className="req"> *</span></span>
            <span className="ifield phone"><span className="pre" dir="ltr">🇪🇬 +20</span><input name="guardian_phone" type="tel" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" required /></span>
            {lang !== 'ar' && <Ar>رقم هاتف ولي الأمر (مطلوب)</Ar>}</label>
        </div>
      )}

      <div className="row2">
        <F label={t('Password', 'كلمة المرور')} ar={t('ثمانية أحرف على الأقل', '')} icon="lock" req>
          <input name="password" type={pw} dir="ltr" autoComplete="new-password" minLength={8} required placeholder={t('At least 8 characters', '8 أحرف على الأقل')} /><Eye />
        </F>
        <F label={t('Confirm password', 'تأكيد كلمة المرور')} ar={t('أعد كتابة كلمة المرور', '')} icon="lock" req>
          <input name="confirm" type={pw} dir="ltr" autoComplete="new-password" minLength={8} required placeholder={t('Type it again', 'أعد كتابتها')} /><Eye />
        </F>
      </div>

      <label className="f"><span>{t('Profile photo', 'الصورة الشخصية')} <small>{t('Optional', 'اختياري')}</small></span>
        <span className="ifield photo" onClick={() => fileRef.current?.click()}>
          {preview ? <img src={preview} alt="" className="pprev" /> : <Icon n="image" />}
          <span className="mut">{photo ? t('Photo chosen. Tap to change.', 'تم اختيار الصورة، اضغط للتغيير.') : t('Choose a photo', 'اختر صورة')}</span>
          <input ref={fileRef} name="photo_pick" type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} hidden />
        </span>
      </label>

      <label className="consent"><input type="checkbox" name="consent" value="1" required />
        <span>{t('I agree that the BoUdy Academy team may contact me (and my parent or guardian) about my registration and courses.', 'أوافق على تواصل فريق BoUdy Academy معي (ومع ولي أمري) بخصوص التسجيل والكورسات.')}</span>
      </label>

      {st?.error && <p className="err" role="status">{st.error}</p>}
      <button className="btn big" type="submit" style={{ width: '100%' }} disabled={pending}>{pending ? t('Please wait…', 'برجاء الانتظار…') : t('Create my account', 'إنشاء الحساب')}</button>
      <p className="small" style={{ textAlign: 'center', marginTop: 12 }}>{t('Already have an account?', 'لديك حساب بالفعل؟')} <Link href="/login">{t('Sign in', 'سجّل الدخول')}</Link></p>
    </form>
  );
}
