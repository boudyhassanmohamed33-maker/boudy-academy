import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireViewer } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import Avatar from '@/components/Avatar';
import { cairo, cairoDate, fmtEGP } from '@/lib/util';
import { getT } from '@/lib/lang';
import { packageText, sortTracks, isMust } from '@/lib/tracks';
import { setMustId, setHidden } from '@/app/actions/students';
import { resetDevices } from '@/app/actions/manage';
import { activeFaculties, getFaculties } from '@/lib/faculties';
import PackageForm from './PackageForm';
import ActForm from '@/components/ActForm';
import { setParentEmail } from '@/app/actions/mail';
import { reopenLate } from '@/app/actions/late';
import RequestGuide from '@/components/RequestGuide';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Student details' };

const GRADE = { 'Grade 1': ['Grade 1 secondary', 'الصف الأول الثانوي'], 'Grade 2': ['Grade 2 secondary', 'الصف الثاني الثانوي'], 'Grade 3': ['Grade 3 secondary', 'الصف الثالث الثانوي'] };
const ST = { in_progress: ['In progress', 'جارٍ'], submitted: ['Waiting for marking', 'بانتظار التصحيح'], graded: ['Marked', 'تم التصحيح'] };

// Everything about one student on one page: opened by clicking the student's email.
// The admin and the admin team see it all; a teacher sees what belongs to their own courses.
export default async function StudentDetail({ params }) {
  const { lang, t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const { sb, profile } = await requireViewer();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  // fees and promo codes are money: the admin only, never the admin team
  const money = profile.role === 'admin';
  // round 32: the course's teacher also sees what their student paid and still owes (read only)
  const showFees = money || profile.role === 'teacher';
  const { data: st } = await sb.from('profiles')
    .select('id, full_name, phone, whatsapp, email, blocked, removed_at, university_id, faculty, study_year, approval, avatar_path, guardian_name, guardian_phone, parent_email, parent_optout, school_name, grade, city, student_code, must_id, hidden, max_devices, lang, created_at, late_hold, universities(name, short, kind)')
    .eq('id', id).eq('role', 'student').maybeSingle();
  if (!st || (st.removed_at && profile.role !== 'admin')) notFound();
  // the admin has opened this student: the «جديد» mark in the students list goes
  if (profile.role === 'admin') await sb.from('new_students').delete().eq('student_id', id);
  const mustUni = st.universities?.kind === 'uni' && isMust(st.universities);

  const [{ data: ovs }, { data: subjects }, { data: devices }, { data: fees }, { data: views }, { data: attempts }, { data: chats }] = await Promise.all([
    sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', id),
    sb.from('subjects').select('id, name').order('name'),
    boss ? sb.from('student_devices').select('id, label, first_seen, last_seen, revoked').eq('student_id', id).order('last_seen', { ascending: false }) : { data: [] },
    showFees ? sb.from('student_course_payments').select('subject_id, total, paid, status, note, updated_at').eq('student_id', id) : { data: [] },
    sb.from('lesson_views').select('lesson_id, opens, plays, last_at, lessons(title, subject_id)').eq('student_id', id).order('last_at', { ascending: false }).limit(60),
    sb.from('exam_attempts').select('id, status, total, auto_score, max_score, submitted_at, late, exams(title, subjects(name))').eq('student_id', id).order('submitted_at', { ascending: false, nullsFirst: true }).limit(60),
    sb.from('chats').select('id, title, status, last_message_at, subject_id').eq('student_id', id).order('last_message_at', { ascending: false }).limit(60),
  ]);
  // lessons this student is late on (deadline passed, not watched to the end)
  const { data: late } = await sb.from('lesson_late').select('lesson_id, warned_at, held_at, mailed_at, lessons(title, subjects(name))').eq('student_id', id).is('cleared_at', null).order('warned_at', { ascending: false }).limit(20);
  // promo codes shown to this student (the admin only)
  const { data: promos } = money ? await sb.from('promo_offers').select('offered_at, redeemed_at, promo_codes(code, discount_kind, discount, active, expires_at, subjects(name))').eq('student_id', id).order('offered_at', { ascending: false }).limit(20) : { data: [] };
  let lastSignIn = null;
  if (profile.role === 'admin') {
    try { const { data } = await supabaseAdmin().auth.admin.getUserById(id); lastSignIn = data?.user?.last_sign_in_at || null; } catch {}
  }
  const subName = Object.fromEntries((subjects || []).map((s) => [s.id, s.name]));
  const courseRows = (subjects || []).map((s) => {
    const sOv = (ovs || []).find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
    const opened = (ovs || []).filter((o) => o.subject_id === s.id && o.lesson_id && o.state === 'open').length;
    const fee = (fees || []).find((f) => f.subject_id === s.id);
    return { s, sOv, opened, fee };
  }).filter((r) => r.sOv || r.opened || r.fee);
  const school = st.universities?.kind === 'school';
  const young = school || st.universities?.kind === 'prep';
  const { data: tracks } = profile.role === 'admin' ? await sb.from('universities').select('id, name, kind, position').order('name') : { data: [] };
  const Row = ({ k, v, ltr }) => (v ? <div><span className="mut">{k}</span><b dir={ltr ? 'ltr' : undefined}>{v}</b></div> : null);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1100 }}>
      <p className="small"><Link href="/staff/students">{t('← Students', '→ الطلاب')}</Link>{profile.role === 'admin' && <> · <Link href="/staff/accounts">{t('Accounts', 'الحسابات')}</Link></>}</p>
      <div className="panel sdhead">
        <Avatar id={st.id} path={st.avatar_path} name={st.full_name} size={72} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <h2 style={{ margin: 0 }}>{st.full_name}</h2>
          <div className="small mut" dir="ltr" style={{ textAlign: 'start' }}>{st.email}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
            <span className="tag">{t('Code', 'الكود')}{' '}<code>{st.student_code}</code></span>
            {st.blocked && <span className="tag bad">{t('Banned', 'محظور')}</span>}
            {st.hidden && <span className="tag hidtag">{t('Hidden', 'مخفي')}</span>}
            {st.removed_at && <span className="tag bad">{t('Removed', 'محذوف')} {cairoDate(st.removed_at, lang)}</span>}
            <span className="tag">{st.lang === 'ar' ? t('Uses Arabic', 'يستخدم العربية') : t('Uses English', 'يستخدم الإنجليزية')}</span>
          </div>
        </div>
        {!st.removed_at && <Link className="btn sm" href={`/staff/students?s=${st.id}`}>{t('Manage access', 'إدارة الوصول')}</Link>}
      </div>

      {profile.role === 'admin' && !st.removed_at && (
        <div className="panel" style={{ marginBottom: 14 }}>
          <h3 style={{ marginTop: 0 }}>{st.hidden ? t('Hidden student', 'طالب مخفي') : t('Hide this student', 'إخفاء الطالب')}</h3>
          <p className="small" style={{ marginTop: 0 }}>{st.hidden
            ? t('Only you see this student. Teachers, the scientific and admin teams and other students do not see them anywhere (lists, counts, chats, rankings, sales). Their homework, exams and messages come to you only, and they add nothing to a teacher’s money.', 'هذا الطالب يظهر لك فقط. المدرسون والتيم العلمي والإداري والطلاب الآخرون لا يرونه في أي مكان (القوائم والأعداد والمحادثات والترتيب والمبيعات). واجباته وامتحاناته ورسائله تصلك أنت فقط، ولا يُحسب له شيء في مستحقات المدرس.')
            : t('For a student you open courses for free: after hiding, only you see them. Then open their courses from «Manage access».', 'للطالب اللي بتفتحله كورسات مجانًا: بعد الإخفاء يظهر لك أنت فقط، وبعدين افتح له الكورسات من «إدارة الوصول».')}</p>
          <ActForm action={setHidden} submit={st.hidden ? t('Show to the team again', 'إظهاره للفريق مرة أخرى') : t('Hide from teachers and the team', 'إخفاء عن المدرسين والفريق')}
            confirm={st.hidden ? t('Show this student to the teachers and the team again?', 'إظهار الطالب للمدرسين والفريق مرة أخرى؟') : t('Hide this student? Any course openings in the sales log for them are removed, since they are free.', 'إخفاء الطالب؟ أي فتح مسجّل له في سجل المبيعات هيتمسح لأنه مجاني.')}>
            <input type="hidden" name="id" value={st.id} />
            <input type="hidden" name="hidden" value={st.hidden ? '0' : '1'} />
          </ActForm>
        </div>
      )}

      {(st.late_hold || (late || []).length > 0) && (
        <div className="panel" style={{ borderColor: st.late_hold ? 'var(--bad, #b3261e)' : undefined, marginBottom: 14 }}>
          <h3 style={{ marginTop: 0 }}>{st.late_hold ? t('⛔ Account on hold for being late', '⛔ الحساب موقوف بسبب التأخير') : t('⏰ Late on lessons', '⏰ متأخر في حصص')}</h3>
          <ul className="small" style={{ margin: '0 0 8px' }}>
            {(late || []).map((x) => <li key={x.lesson_id}>{x.lessons?.title}{x.lessons?.subjects?.name ? ` · ${x.lessons.subjects.name}` : ''} · {t('warned', 'تنبيه')} {cairo(x.warned_at, lang)}{x.held_at ? ` · ${t('on hold', 'إيقاف')} ${cairo(x.held_at, lang)}` : ''}{x.mailed_at ? ` · ${t('parent e-mailed', 'تم إبلاغ ولي الأمر')}` : ''}</li>)}
          </ul>
          <RequestGuide kind="late" />
          <ActForm action={reopenLate} submit={t('Reopen the account', 'إعادة فتح الحساب')} confirm={t('Reopen this account? The late lessons will not count again.', 'إعادة فتح الحساب؟ لن تُحتسب هذه الحصص المتأخرة مرة أخرى.')}>
            <input type="hidden" name="id" value={st.id} />
          </ActForm>
        </div>
      )}

      <div className="two">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Profile', 'الملف الشخصي')}</h3>
          <div className="kv">
            {(mustUni || st.must_id) && <Row k={t('University ID', 'الرقم الجامعي')} v={st.must_id || t('Not added yet', 'لم يُضف بعد')} ltr={!!st.must_id} />}
            <Row k={t('Mobile', 'الهاتف')} v={st.phone} ltr />
            <Row k={t('WhatsApp', 'واتساب')} v={st.whatsapp} ltr />
            <Row k={t('Package', 'الباقة')} v={st.universities ? packageText(st, st.universities, t) : t('Not set', 'غير محدد')} />
            <Row k={school && !st.study_year ? t('Grade', 'الصف') : null} v={school && !st.study_year ? (GRADE[st.grade] ? t(...GRADE[st.grade]) : st.grade) : null} />
            <Row k={young ? t('School', 'المدرسة') : t('Faculty (as typed)', 'الكلية (كما كُتبت)')} v={st.school_name} />
            <Row k={t('City', 'المحافظة')} v={st.city} />
            {young && <Row k={t('Parent or guardian', 'ولي الأمر')} v={st.guardian_name} />}
            {young && <Row k={t('Guardian mobile', 'هاتف ولي الأمر')} v={st.guardian_phone} ltr />}
            {young && !boss && <Row k={t('Parent e-mail', 'بريد ولي الأمر')} v={st.parent_email} ltr />}
            <Row k={t('Joined', 'تاريخ التسجيل')} v={cairo(st.created_at, lang)} />
            {profile.role === 'admin' && <Row k={t('Last sign-in', 'آخر تسجيل دخول')} v={lastSignIn ? cairo(lastSignIn, lang) : t('Never', 'لم يسجل بعد')} />}
            {boss && <Row k={t('Device limit', 'حد الأجهزة')} v={String(st.max_devices ?? '')} />}
          </div>
          {young && boss && (
            <ActForm action={setParentEmail} submit={t('Save', 'حفظ')} style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={st.id} />
              <label className="f">{t('Parent e-mail (exam grades go here)', 'بريد ولي الأمر (تصله درجات الامتحانات)')}
                <input name="parent_email" type="email" maxLength={200} defaultValue={st.parent_email || ''} dir="ltr" placeholder="parent@example.com" /></label>
              <p className="small mut" style={{ margin: 0 }}>{st.parent_email && st.parent_optout
                ? t('The parent stopped these e-mails from the link in an e-mail. Saving again turns them back on, so only do it if the parent asked.', 'أوقف ولي الأمر هذه الرسائل من الرابط في الرسالة. الحفظ مرة أخرى يعيد تشغيلها، فافعل ذلك فقط إذا طلب ولي الأمر.')
                : t('Only you and the admin team can add it, after you confirm it with the parent. Leave it empty to remove it.', 'تضيفه أنت والتيم الإداري فقط بعد التأكد منه مع ولي الأمر. اتركه فارغًا لحذفه.')}</p>
            </ActForm>
          )}
          {profile.role === 'admin' && (mustUni || st.must_id) && (
            <ActForm action={setMustId} submit={t('Save ID', 'حفظ الرقم')} style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={st.id} />
              <label className="f">{t('University ID (MUST)', 'الرقم الجامعي (جامعة مصر)')}
                <input name="must_id" dir="ltr" inputMode="numeric" maxLength={20} defaultValue={st.must_id || ''} placeholder="200012345" /></label>
              <p className="small mut" style={{ margin: 0 }}>{t('The student writes it once; only you can change it after that. Leave it empty to remove it.', 'يكتبه الطالب مرة واحدة، وبعدها تعدّله أنت فقط. اتركه فارغًا لحذفه.')}</p>
            </ActForm>
          )}
          {profile.role === 'admin' && <PackageForm id={st.id} tracks={sortTracks(tracks)} faculties={(await activeFaculties()).map(({ key, name_en, name_ar }) => ({ key, name_en, name_ar }))} uni={st.university_id} faculty={st.faculty} year={st.study_year} />}
        </div>
        {boss && (
          <div className="panel">
            <h3 style={{ marginTop: 0 }}>{t('Devices', 'الأجهزة')}</h3>
            {!(devices || []).length ? <p className="mut small">{t('No devices yet.', 'لا توجد أجهزة بعد.')}</p> : (
              <table className="acct"><thead><tr><th>{t('Device', 'الجهاز')}</th><th>{t('First seen', 'أول ظهور')}</th><th>{t('Last seen', 'آخر ظهور')}</th><th></th></tr></thead><tbody>
                {devices.map((d) => <tr key={d.id}><td>{d.label || t('Device', 'جهاز')}</td><td>{cairoDate(d.first_seen, lang)}</td><td>{cairo(d.last_seen, lang)}</td><td>{d.revoked ? <span className="tag bad">{t('Removed', 'محذوف')}</span> : <span className="tag ok">{t('Active', 'نشط')}</span>}</td></tr>)}
              </tbody></table>
            )}
            {!st.removed_at && (
              <ActForm action={resetDevices} submit={profile.role === 'manager' ? t('Ask the admin to reset all devices', 'طلب إعادة ضبط كل الأجهزة من المدير') : t('Reset all devices', 'إعادة ضبط كل الأجهزة')} btn="btn sm ghost" style={{ marginTop: 10 }}
                confirm={t('Reset all devices of this student? Every device is cleared and they are signed out, then they sign in again and the new devices are counted from zero.', 'إعادة ضبط كل أجهزة هذا الطالب؟ ستُمسح كل الأجهزة المسجلة ويخرج من الموقع، ثم يسجل الدخول من جديد وتُحسب الأجهزة من الصفر.')}>
                <input type="hidden" name="student_id" value={st.id} />
              </ActForm>
            )}
          </div>
        )}
      </div>

      {promos?.length > 0 && (
        <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{t('Promo codes', 'أكواد الخصم')}</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {promos.filter((o) => o.promo_codes).map((o, i) => (
              <span key={i} className={`tag ${o.redeemed_at ? 'ok' : ''}`}>
                <b dir="ltr">{o.promo_codes.code}</b> · {o.promo_codes.discount_kind === 'percent' ? `${Number(o.promo_codes.discount)}%` : `${Number(o.promo_codes.discount)} ${t('EGP', 'ج.م')}`} · {o.promo_codes.subjects?.name || t('Any course', 'أي كورس')} · {o.redeemed_at ? t('Activated', 'تم التفعيل') : t('Not used yet', 'لم يُستخدم بعد')}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>{showFees ? t('Courses, access and fees', 'الكورسات والوصول والرسوم') : t('Courses and access', 'الكورسات والوصول')}</h3>
        {!courseRows.length ? <p className="mut small">{t('No course has been opened for this student yet.', 'لم يُفتح أي كورس لهذا الطالب بعد.')}</p> : (
          <table className="acct"><thead><tr><th>{t('Course', 'الكورس')}</th><th>{t('Access', 'الوصول')}</th>{showFees && <th>{t('Fees', 'الرسوم')}</th>}</tr></thead><tbody>
            {courseRows.map(({ s, sOv, opened, fee }) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>{sOv === 'all' ? <span className="tag ok">{t('All lessons', 'كل الدروس')}</span> : sOv === 'open' ? <span className="tag ok">{t('Open', 'مفتوح')} · {opened} {t('lessons', 'درس')}</span> : sOv === 'locked' ? <span className="tag bad">{t('Locked', 'مغلق')}</span> : <span className="tag">{t('Locked', 'مغلق')}</span>}</td>
                {showFees && <td>{fee ? <>{t('Paid', 'مدفوع')}{' '}<b>{fmtEGP(fee.paid, lang)}</b> {t('of', 'من')} {fmtEGP(fee.total, lang)}{Number(fee.total) - Number(fee.paid) > 0 ? <> · <span className="tag or">{t('Remaining', 'المتبقي')} {fmtEGP(Number(fee.total) - Number(fee.paid), lang)}</span></> : <> · <span className="tag ok">{t('Paid in full', 'تم السداد بالكامل')}</span></>}{fee.note ? <div className="small mut">{fee.note}</div> : null}</> : <span className="mut">—</span>}</td>}
              </tr>
            ))}
          </tbody></table>
        )}
      </div>

      <div className="two" style={{ marginTop: 16 }}>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Watch history', 'سجل المشاهدة')}</h3>
          {!(views || []).length ? <p className="mut small">{t('No lessons watched yet.', 'لم يشاهد أي درس بعد.')}</p> : (
            <table className="acct"><thead><tr><th>{t('Lesson', 'الدرس')}</th><th>{t('Opened', 'مرات الفتح')}</th><th>{t('Played', 'مرات التشغيل')}</th><th>{t('Last', 'آخر مرة')}</th></tr></thead><tbody>
              {views.map((v) => <tr key={v.lesson_id}><td>{v.lessons?.title}<div className="small mut">{subName[v.lessons?.subject_id] || ''}</div></td><td>{v.opens}</td><td>{v.plays}</td><td>{cairo(v.last_at, lang)}</td></tr>)}
            </tbody></table>
          )}
        </div>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Exam results', 'نتائج الاختبارات')}</h3>
          {!(attempts || []).length ? <p className="mut small">{t('No exams taken yet.', 'لم يدخل أي اختبار بعد.')}</p> : (
            <table className="acct"><thead><tr><th>{t('Exam', 'الاختبار')}</th><th>{t('Result', 'النتيجة')}</th><th>{t('Date', 'التاريخ')}</th></tr></thead><tbody>
              {attempts.map((a) => (
                <tr key={a.id}>
                  <td>{a.exams?.title}<div className="small mut">{a.exams?.subjects?.name}</div></td>
                  <td>{a.status === 'graded' ? <b>{a.total ?? a.auto_score} / {a.max_score}</b> : <span className="tag">{ST[a.status] ? t(...ST[a.status]) : a.status}</span>}{a.late && <span className="tag or">{t('Late', 'متأخر')}</span>}{a.status !== 'in_progress' && <> <Link className="small" href={`/staff/exams/attempt/${a.id}`}>{t('Open', 'فتح')}</Link></>}</td>
                  <td>{a.submitted_at ? cairo(a.submitted_at, lang) : '—'}</td>
                </tr>
              ))}
            </tbody></table>
          )}
        </div>
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('Chats', 'المحادثات')}</h3>
        {!(chats || []).length ? <p className="mut small">{t('No chats yet.', 'لا توجد محادثات بعد.')}</p> : (
          <table className="acct"><thead><tr><th>{t('Title', 'العنوان')}</th><th>{t('Course', 'الكورس')}</th><th>{t('Status', 'الحالة')}</th><th>{t('Last message', 'آخر رسالة')}</th></tr></thead><tbody>
            {chats.map((c) => <tr key={c.id}><td><Link href={`/staff/chats/${c.id}`}>{c.title}</Link></td><td>{subName[c.subject_id] || ''}</td><td>{c.status === 'open' ? <span className="tag ok">{t('Open', 'مفتوح')}</span> : <span className="tag">{t('Ended', 'منتهية')}</span>}</td><td>{cairo(c.last_message_at, lang)}</td></tr>)}
          </tbody></table>
        )}
      </div>
    </div></div>
  );
}
