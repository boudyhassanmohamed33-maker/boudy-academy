'use client';
import { useActionState, useEffect, useMemo, useRef, useState, startTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signUp } from '@/app/actions/auth';
import Icon from '@/components/Icon';
import Ar from '@/components/Ar';
import { pick } from '@/lib/i18n';
import { normPhone, okPhone, okEmail, normWhats, okWhats, normMustId, okMustId } from '@/lib/phone';
import { isMust } from '@/lib/tracks';

const GOV = ['Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Sharqia', 'Dakahlia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Port Said', 'Ismailia', 'Suez', 'Faiyum', 'Beni Suef', 'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea', 'New Valley', 'Matrouh', 'North Sinai', 'South Sinai'];
const GOV_AR = ['القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر', 'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء'];
const EMPTY = { full_name: '', email: '', phone: '', whatsapp: '', city: '', school_name: '', guardian_name: '', guardian_phone: '', password: '', confirm: '', study_year: '', university_id: '', faculty: '', must_id: '' };

// shrink the chosen photo to a 512 px square JPEG before sending
async function squareJpeg(file) {
  const img = await createImageBitmap(file);
  const s = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 512, 512);
  return await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

// 0 empty, 1 weak, 2 fair, 3 strong
function strength(p) {
  if (!p) return 0;
  let n = 0;
  if (p.length >= 8) n++;
  if (/[a-zA-Z]/.test(p) && /\d/.test(p)) n++;
  if (p.length >= 11 || /[^a-zA-Z0-9]/.test(p)) n++;
  return Math.max(1, n);
}

// a field with its label, a tick when it is right and a hint right under it when it is not
function Fx({ id, k, label, ar, icon, req, opt, state, hint, extra, cls = '', children }) {
  return (
    <div className={`f fx ${state ? `is-${state}` : ''}`} data-field={k}>
      <label htmlFor={id}>{label}{req && <span className="req"> *</span>}{opt && <> <small className="mut">{opt}</small></>}</label>
      <span className={`ifield ${cls}`}>
        {icon && <Icon n={icon} />}{children}
        <span className="fxmark" aria-hidden="true">{state === 'ok' ? '✓' : state === 'bad' ? '!' : ''}</span>
      </span>
      {state === 'bad' && hint ? <span className="fxhint" role="alert">{hint}{extra}</span> : ar ? <Ar>{ar}</Ar> : null}
    </div>
  );
}

export default function SignupForm({ lang, unis, facs, startTrack }) {
  const t = pick(lang);
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [st, act, pending] = useActionState(signUp, null);
  const [track, setTrack] = useState(['school', 'prep', 'uni'].includes(startTrack) ? startTrack : '');
  const [v, setV] = useState(EMPTY);
  const [seen, setSeen] = useState({});
  const [tried, setTried] = useState(false);
  const [consent, setConsent] = useState(false);
  const [show, setShow] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [srvErr, setSrvErr] = useState(null); // the server's answer, until the student edits that field
  const fileRef = useRef(null);
  const formRef = useRef(null);
  const young = track === 'school' || track === 'prep';
  // MUST students write their university ID too
  const mustUni = track === 'uni' && isMust(unis.find((u) => u.id === v.university_id));
  const set = (k) => (e) => { const val = e.target.value; setV((o) => ({ ...o, [k]: val })); if (srvErr?.field === k) setSrvErr(null); };
  const touch = (k) => () => setSeen((o) => ({ ...o, [k]: true }));

  // what is still wrong, field by field (the same rules as the server)
  const phone = normPhone(v.phone), gphone = normPhone(v.guardian_phone), wa = normWhats(v.whatsapp);
  const problems = useMemo(() => {
    const p = {};
    if (!track) p.track = t('Choose where you study.', 'اختر مرحلتك الدراسية.');
    if (v.full_name.trim().length < 3) p.full_name = t('Write your full name (at least 3 letters).', 'اكتب اسمك بالكامل (3 أحرف على الأقل).');
    if (track === 'school' && !v.study_year) p.study_year = t('Choose your grade.', 'اختر الصف الدراسي.');
    if (track === 'uni' && !v.university_id) p.university_id = t('Choose your university.', 'اختر الجامعة.');
    if (track === 'uni' && !v.faculty) p.faculty = t('Choose your faculty.', 'اختر الكلية.');
    if (mustUni && !okMustId(normMustId(v.must_id))) p.must_id = t('Write your university ID (numbers only).', 'اكتب الرقم الجامعي (أرقام فقط).');
    if (!okEmail(v.email)) p.email = t('Write a full email, like name@gmail.com.', 'اكتب البريد كاملًا، مثل name@gmail.com.');
    if (!okPhone(phone)) p.phone = t('11 digits starting with 010, 011, 012 or 015.', '11 رقمًا يبدأ بـ 010 أو 011 أو 012 أو 015.');
    if (!okWhats(wa)) p.whatsapp = t('An Egyptian number (11 digits), or a number from another country starting with +.', 'رقم مصري من 11 رقمًا، أو رقم من دولة أخرى يبدأ بـ +.');
    if (young && !okPhone(gphone)) p.guardian_phone = t('The parent or guardian mobile (11 digits).', 'رقم هاتف ولي الأمر (11 رقمًا).');
    else if (young && gphone === phone) p.guardian_phone = t('Use a number different from yours.', 'اكتب رقمًا مختلفًا عن رقمك.');
    if (v.password.length < 8) p.password = t('At least 8 characters.', '8 أحرف على الأقل.');
    if (!v.confirm || v.confirm !== v.password) p.confirm = t('Type the same password again.', 'اكتب نفس كلمة المرور مرة أخرى.');
    if (!consent) p.consent = t('Tick this box to continue.', 'ضع علامة هنا للمتابعة.');
    return p;
  }, [track, v, phone, gphone, wa, young, consent, mustUni, t]);

  // the steps the progress bar counts
  const steps = [
    ['track', !problems.track && (track !== 'school' || !problems.study_year) && (track !== 'uni' || (!problems.university_id && !problems.faculty && !problems.must_id))],
    ['full_name', !problems.full_name],
    ['contact', !problems.email && !problems.phone && !problems.whatsapp],
    ...(young ? [['guardian', !problems.guardian_phone]] : []),
    ['password', !problems.password && !problems.confirm],
    ['consent', !problems.consent],
  ];
  const done = steps.filter((s) => s[1]).length;
  const pct = Math.round((done / steps.length) * 100);

  const stateOf = (k) => {
    if (srvErr?.field === k) return 'bad';
    const filled = String(v[k] ?? '').length > 0;
    if (problems[k]) return (seen[k] && filled) || tried ? 'bad' : '';
    return filled ? 'ok' : '';
  };
  const hintOf = (k) => (srvErr?.field === k ? srvErr.error : problems[k]);

  // the server answered: an error goes next to its field and the page moves there; success celebrates
  useEffect(() => {
    if (!st) return;
    if (st.error) {
      setSrvErr(st);
      const el = st.field && formRef.current?.querySelector(`[data-field="${st.field}"]`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.querySelector('input,select')?.focus({ preventScroll: true }); }
    }
    if (st.done) {
      const id = setTimeout(() => routerRef.current.replace(st.to || '/dashboard'), 1600);
      return () => clearTimeout(id);
    }
  }, [st]);

  const onPhoto = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (srvErr?.field === 'photo') setSrvErr(null);
    try { const b = await squareJpeg(f); setPhoto(b); setPreview(URL.createObjectURL(b)); } catch { setPhoto(null); setPreview(''); }
  };
  const onSubmit = (e) => {
    e.preventDefault();
    setTried(true);
    const first = Object.keys(problems)[0];
    if (first) {
      const el = formRef.current?.querySelector(`[data-field="${first}"]`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); el.querySelector('input,select')?.focus({ preventScroll: true }); }
      return;
    }
    const fd = new FormData();
    fd.set('track', track);
    for (const [k, val] of Object.entries(v)) fd.set(k, k === 'phone' ? phone : k === 'guardian_phone' ? gphone : k === 'whatsapp' ? wa : k === 'must_id' ? (mustUni ? normMustId(val) : '') : val);
    if (consent) fd.set('consent', '1');
    if (photo) fd.set('photo', photo, 'photo.jpg');
    setSrvErr(null);
    startTransition(() => act(fd));
  };
  const pw = show ? 'text' : 'password';
  const Eye = () => (
    <button type="button" className="eyebtn" onClick={() => setShow(!show)} aria-label={show ? t('Hide password', 'إخفاء كلمة المرور') : t('Show password', 'إظهار كلمة المرور')}><Icon n={show ? 'eyeoff' : 'eye'} /></button>
  );
  const takenLinks = srvErr?.taken ? (
    <span className="fxlinks">
      <Link href="/login">{t('Sign in', 'تسجيل الدخول')}</Link>
      <Link href="/forgot">{t('Forgot password?', 'نسيت كلمة المرور؟')}</Link>
    </span>
  ) : null;
  const sg = strength(v.password);

  if (st?.done || st?.ok) {
    return (
      <div className="sdone" role="status">
        <div className="sburst" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--a': `${i * 20}deg`, '--c': ['#fc7300', '#2aa8e0', '#16a34a', '#facc15', '#ec4899', '#8b5cf6'][i % 6] }} />)}</div>
        <div className="cwcheck" aria-hidden="true"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg></div>
        <h3>{t('Welcome to BoUdy Academy!', 'أهلًا بك في BoUdy Academy!')}</h3>
        {st.done
          ? <p className="mut">{t('Your account is ready. Opening your dashboard…', 'حسابك جاهز. جارٍ فتح لوحتك…')}</p>
          : <><p>{st.ok}</p>{st.email && <p className="small mut" dir="ltr">{st.email}</p>}<p className="small mut">{t('Can’t find it? Check the Spam folder.', 'لم تجد الرسالة؟ تحقق من مجلد Spam.')}</p><Link className="btn" href="/login">{t('Go to sign in', 'الذهاب لتسجيل الدخول')}</Link></>}
      </div>
    );
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="sfields" noValidate>
      <div className="sprog" aria-label={t(`${done} of ${steps.length} steps done`, `تم ${done} من ${steps.length} خطوات`)}>
        <div className="sprogbar"><span style={{ width: `${pct}%` }} /></div>
        <span className="sprogtxt">{pct === 100 ? t('All set, press Create my account 🎉', 'كل شيء جاهز، اضغط إنشاء الحساب 🎉') : t(`Step ${Math.min(done + 1, steps.length)} of ${steps.length}`, `الخطوة ${Math.min(done + 1, steps.length)} من ${steps.length}`)}</span>
      </div>

      <fieldset className={`trackpick ${tried && problems.track ? 'is-bad' : ''}`} data-field="track">
        <legend>{t('I am a student in', 'أنا طالب في')}<span className="req"> *</span></legend>
        <label className={track === 'school' ? 'on' : ''}><input type="radio" name="track" value="school" checked={track === 'school'} onChange={() => setTrack('school')} /><Icon n="school" /><span><b>{t('Thanaweya Amma', 'الثانوية العامة')}</b>{lang !== 'ar' && <small lang="ar">ثانوية عامة</small>}</span></label>
        <label className={track === 'prep' ? 'on' : ''}><input type="radio" name="track" value="prep" checked={track === 'prep'} onChange={() => setTrack('prep')} /><Icon n="book" /><span><b>{t('3rd Preparatory', 'الصف الثالث الإعدادي')}</b>{lang !== 'ar' && <small lang="ar">ثالثة إعدادي</small>}</span></label>
        <label className={track === 'uni' ? 'on' : ''}><input type="radio" name="track" value="uni" checked={track === 'uni'} onChange={() => setTrack('uni')} /><Icon n="cap" /><span><b>{t('University', 'الجامعة')}</b>{lang !== 'ar' && <small lang="ar">جامعة</small>}</span></label>
        {((tried && problems.track) || srvErr?.field === 'track') && <span className="fxhint" role="alert">{srvErr?.field === 'track' ? srvErr.error : problems.track}</span>}
      </fieldset>

      <Fx id="su-name" k="full_name" label={t('Full name', 'الاسم بالكامل')} ar={t('اسم الطالب بالكامل', '')} icon="user" req state={stateOf('full_name')} hint={hintOf('full_name')}>
        <input id="su-name" value={v.full_name} onChange={set('full_name')} onBlur={touch('full_name')} autoComplete="name" maxLength={80} placeholder={t('Your full name', 'اكتب اسمك بالكامل')} />
      </Fx>

      {track === 'school' && (
        <div className="row2">
          <Fx id="su-grade" k="study_year" label={t('Grade', 'الصف الدراسي')} ar={lang !== 'ar' ? 'الصف الدراسي' : ''} icon="layers" req state={stateOf('study_year')} hint={hintOf('study_year')}>
            <select id="su-grade" value={v.study_year} onChange={set('study_year')} onBlur={touch('study_year')}>
              <option value="" disabled>{t('Choose your grade', 'اختر الصف')}</option>
              <option value="sec1">{t('1st secondary', 'الصف الأول الثانوي')}</option>
              <option value="sec2">{t('2nd secondary', 'الصف الثاني الثانوي')}</option>
              <option value="sec3">{t('3rd secondary', 'الصف الثالث الثانوي')}</option>
            </select>
          </Fx>
          <Fx id="su-school" k="school_name" label={t('School', 'المدرسة')} ar={t('اسم المدرسة', '')} icon="school" opt={t('(optional)', '(اختياري)')}>
            <input id="su-school" value={v.school_name} onChange={set('school_name')} maxLength={120} placeholder={t('School name', 'اسم المدرسة')} />
          </Fx>
        </div>
      )}
      {track === 'prep' && (
        <Fx id="su-school" k="school_name" label={t('School', 'المدرسة')} ar={t('اسم المدرسة', '')} icon="school" opt={t('(optional)', '(اختياري)')}>
          <input id="su-school" value={v.school_name} onChange={set('school_name')} maxLength={120} placeholder={t('School name', 'اسم المدرسة')} />
        </Fx>
      )}
      {track === 'uni' && (
        <div className="row2">
          <Fx id="su-uni" k="university_id" label={t('University', 'الجامعة')} ar={lang !== 'ar' ? 'اختر جامعتك' : ''} icon="cap" req state={stateOf('university_id')} hint={hintOf('university_id')}>
            <select id="su-uni" value={v.university_id} onChange={set('university_id')} onBlur={touch('university_id')}>
              <option value="" disabled>{t('Choose your university', 'اختر الجامعة')}</option>
              {unis.map((u) => <option key={u.id} value={u.id}>{u.name}{u.short ? ` (${u.short})` : ''}</option>)}
            </select>
          </Fx>
          <Fx id="su-fac" k="faculty" label={t('Faculty', 'الكلية')} ar={lang !== 'ar' ? 'الكلية' : ''} icon="school" req state={stateOf('faculty')} hint={hintOf('faculty')}>
            <select id="su-fac" value={v.faculty} onBlur={touch('faculty')} onChange={(e) => { const f = e.target.value; setV((o) => ({ ...o, faculty: f, study_year: o.study_year === 'p' && f !== 'eng' ? '' : o.study_year })); if (srvErr?.field === 'faculty') setSrvErr(null); }}>
              <option value="" disabled>{t('Choose your faculty', 'اختر الكلية')}</option>
              {(facs || []).map((f) => <option key={f.key} value={f.key}>{t(f.name_en || f.name_ar, f.name_ar || f.name_en)}</option>)}
            </select>
          </Fx>
        </div>
      )}
      {mustUni && (
        <Fx id="su-mustid" k="must_id" label={t('University ID', 'الرقم الجامعي')} ar={lang !== 'ar' ? 'الرقم الجامعي (ID)' : ''} icon="cap" req state={stateOf('must_id')} hint={hintOf('must_id')}>
          <input id="su-mustid" value={v.must_id} onChange={set('must_id')} onBlur={touch('must_id')} dir="ltr" inputMode="numeric" autoComplete="off" maxLength={20} placeholder={t('Your MUST ID', 'الـ ID الخاص بك في جامعة مصر')} />
        </Fx>
      )}
      {track === 'uni' && (
        <Fx id="su-year" k="study_year" label={t('Year', 'الفرقة')} ar={lang !== 'ar' ? 'الفرقة (اختياري)' : ''} icon="layers" opt={t('(optional)', '(اختياري)')}>
          <select id="su-year" value={v.study_year} onChange={set('study_year')}>
            <option value="">{t('Choose your year', 'اختر الفرقة')}</option>
            {v.faculty === 'eng' && <option value="p">{t('Preparatory year', 'الإعدادي')}</option>}
            <option value="1">{t('1st year', 'الفرقة الأولى')}</option>
            <option value="2">{t('2nd year', 'الفرقة الثانية')}</option>
            <option value="3">{t('3rd year', 'الفرقة الثالثة')}</option>
            <option value="4">{t('4th year', 'الفرقة الرابعة')}</option>
          </select>
        </Fx>
      )}
      {young && (
        <p className="small mut" style={{ margin: '0 0 12px' }}>{t('School and preparatory accounts are reviewed by the academy before they open. You will see a waiting message until then.', 'حسابات طلاب المدارس والإعدادي تراجعها الأكاديمية قبل فتحها، وستظهر لك رسالة انتظار حتى يتم ذلك.')}</p>
      )}

      <div className="row2">
        <Fx id="su-email" k="email" label={t('Email', 'البريد الإلكتروني')} ar={t('البريد الإلكتروني', '')} icon="mail" req state={stateOf('email')} hint={hintOf('email')} extra={srvErr?.field === 'email' ? takenLinks : null}>
          <input id="su-email" value={v.email} onChange={set('email')} onBlur={touch('email')} type="email" dir="ltr" autoComplete="email" inputMode="email" placeholder="name@example.com" />
        </Fx>
        <Fx id="su-phone" k="phone" label={t('Mobile number', 'رقم هاتف الطالب')} ar={lang !== 'ar' ? 'رقم الهاتف، لا يمكن تغييره بعد التسجيل' : ''} req cls="phone" state={stateOf('phone')} hint={hintOf('phone')} extra={srvErr?.field === 'phone' ? takenLinks : null}>
          <span className="pre" dir="ltr">🇪🇬 +20</span>
          <input id="su-phone" value={v.phone} onChange={set('phone')} onBlur={() => { touch('phone')(); if (okPhone(phone) && v.phone !== phone) setV((o) => ({ ...o, phone })); }} type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="01xxxxxxxxx" />
        </Fx>
      </div>

      <Fx id="su-wa" k="whatsapp" label={t('WhatsApp number', 'رقم واتساب')} ar={lang !== 'ar' ? 'رقم واتساب (اختياري)' : ''} opt={t('(optional; leave empty if it is your mobile number)', '(اختياري، اتركه فارغًا إذا كان نفس رقم الهاتف)')} cls="phone" state={stateOf('whatsapp')} hint={hintOf('whatsapp')}>
        <input id="su-wa" value={v.whatsapp} onChange={set('whatsapp')} onBlur={() => { touch('whatsapp')(); if (wa && okWhats(wa) && v.whatsapp !== wa) setV((o) => ({ ...o, whatsapp: wa })); }} type="tel" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" />
      </Fx>

      <Fx id="su-city" k="city" label={t('City / governorate', 'المحافظة / المدينة')} ar={t('المحافظة', '')} icon="pin" opt={t('(optional)', '(اختياري)')}>
        <input id="su-city" value={v.city} onChange={set('city')} list="govs" maxLength={60} placeholder={t('e.g. Cairo', 'مثال: القاهرة')} />
        <datalist id="govs">{(lang === 'ar' ? GOV_AR : GOV).map((g) => <option key={g} value={g} />)}</datalist>
      </Fx>

      {young && (
        <div className="row2 sguard">
          <Fx id="su-gname" k="guardian_name" label={t('Parent or guardian name', 'اسم ولي الأمر')} ar={t('اسم ولي الأمر', '')} icon="user" opt={t('(optional)', '(اختياري)')}>
            <input id="su-gname" value={v.guardian_name} onChange={set('guardian_name')} maxLength={80} placeholder={t('Name', 'الاسم')} />
          </Fx>
          <Fx id="su-gphone" k="guardian_phone" label={t('Parent or guardian mobile', 'رقم هاتف ولي الأمر')} ar={lang !== 'ar' ? 'رقم هاتف ولي الأمر (مطلوب)' : ''} req cls="phone" state={stateOf('guardian_phone')} hint={hintOf('guardian_phone')}>
            <span className="pre" dir="ltr">🇪🇬 +20</span>
            <input id="su-gphone" value={v.guardian_phone} onChange={set('guardian_phone')} onBlur={() => { touch('guardian_phone')(); if (okPhone(gphone) && v.guardian_phone !== gphone) setV((o) => ({ ...o, guardian_phone: gphone })); }} type="tel" inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" />
          </Fx>
        </div>
      )}

      <div className="row2">
        <div>
          <Fx id="su-pw" k="password" label={t('Password', 'كلمة المرور')} ar={t('ثمانية أحرف على الأقل', '')} icon="lock" req state={stateOf('password')} hint={hintOf('password')}>
            <input id="su-pw" value={v.password} onChange={set('password')} onBlur={touch('password')} type={pw} dir="ltr" autoComplete="new-password" placeholder={t('At least 8 characters', '8 أحرف على الأقل')} /><Eye />
          </Fx>
          {v.password && (
            <div className={`pwmeter s${sg}`} aria-live="polite">
              <span /><span /><span />
              <b>{[t('Too short', 'قصيرة'), t('Weak', 'ضعيفة'), t('Good', 'جيدة'), t('Strong 💪', 'قوية 💪')][v.password.length < 8 ? 0 : sg]}</b>
            </div>
          )}
        </div>
        <Fx id="su-pw2" k="confirm" label={t('Confirm password', 'تأكيد كلمة المرور')} ar={t('أعد كتابة كلمة المرور', '')} icon="lock" req state={stateOf('confirm')} hint={hintOf('confirm')}>
          <input id="su-pw2" value={v.confirm} onChange={set('confirm')} onBlur={touch('confirm')} type={pw} dir="ltr" autoComplete="new-password" placeholder={t('Type it again', 'أعد كتابتها')} /><Eye />
        </Fx>
      </div>

      <div className={`f fx ${srvErr?.field === 'photo' ? 'is-bad' : ''}`} data-field="photo">
        <span className="flabel">{t('Profile photo', 'الصورة الشخصية')} <small>{t('Optional', 'اختياري')}</small></span>
        <span className="ifield photo" role="button" tabIndex={0} onClick={() => fileRef.current?.click()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileRef.current?.click(); } }}>
          {preview ? <img src={preview} alt="" className="pprev" /> : <Icon n="image" />}
          <span className="mut">{photo ? t('Photo chosen. Tap to change.', 'تم اختيار الصورة، اضغط للتغيير.') : t('Choose a photo', 'اختر صورة')}</span>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} hidden />
        </span>
        {srvErr?.field === 'photo' && <span className="fxhint" role="alert">{srvErr.error}</span>}
      </div>

      <div data-field="consent" className={`consentwrap ${(tried && problems.consent) || srvErr?.field === 'consent' ? 'is-bad' : ''}`}>
        <label className="consent"><input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (srvErr?.field === 'consent') setSrvErr(null); }} />
          <span>{t('I agree that the BoUdy Academy team may contact me (and my parent or guardian) about my registration and courses.', 'أوافق على تواصل فريق BoUdy Academy معي (ومع ولي أمري) بخصوص التسجيل والكورسات.')}</span>
        </label>
      </div>

      {srvErr?.error && !srvErr.field && <p className="err" role="alert">{srvErr.error}</p>}
      {tried && Object.keys(problems).length > 0 && !srvErr && <p className="fxsum" role="status">{t('Almost there! Fix the highlighted fields above.', 'اقتربت! صحّح الحقول المعلَّمة باللون الأحمر بالأعلى.')}</p>}
      <button className={`btn big sbtn ${pending ? 'busy' : ''} ${pct === 100 ? 'ready' : ''}`} type="submit" style={{ width: '100%' }} disabled={pending}>
        {pending ? <><span className="spin" aria-hidden="true" />{t('Creating your account…', 'جارٍ إنشاء حسابك…')}</> : <>{t('Create my account', 'إنشاء الحساب')} <Icon n="arrow" className="i flipx" /></>}
      </button>
      <p className="small" style={{ textAlign: 'center', marginTop: 12 }}>{t('Already have an account?', 'لديك حساب بالفعل؟')} <Link href="/login">{t('Sign in', 'سجّل الدخول')}</Link></p>
    </form>
  );
}
