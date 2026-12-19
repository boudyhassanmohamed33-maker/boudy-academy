import Link from 'next/link';
import { requireViewer } from '@/lib/auth';
import { saveFees, setDeviceLimit, removeDevice, resetDevices } from '@/app/actions/manage';
import ActForm from '@/components/ActForm';
import { cairo, fmtEGP } from '@/lib/util';
import { scopeSubjects, teacherCollects } from '@/lib/staff';
import NoOpenNote from '@/components/NoOpenNote';
import { setBlocked, setOverride } from '@/app/actions/staff';
import { paymentsEnabled } from '@/lib/site';
import EmailAccess from './EmailAccess';
import StudentFind from '@/components/StudentFind';
import { toEnDigits } from '@/lib/phone';
import ConfirmButton from '@/components/Confirm';
import Avatar from '@/components/Avatar';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import { trackName, sortTracks, inPackage, packageText, facultyLabel, yearLabel, UNI_YEARS, SCHOOL_YEARS } from '@/lib/tracks';

// subject: locked (default) / may enter (lectures one by one) / every lecture
const SEG_SUBJECT = [['', 'Locked', 'l', 'مغلق'], ['open', 'Open', 'o', 'مفتوح'], ['all', 'All lessons', 'o', 'كل الدروس']];
const SEG_LESSON = [['open', 'Open', 'o', 'مفتوح'], ['locked', 'Locked', 'l', 'مغلق']];
// with payments on: normal = by subscription
const SEG_PAID = [['', 'Default', '', 'افتراضي'], ['all', 'Open', 'o', 'مفتوح'], ['locked', 'Locked', 'l', 'مغلق']];
const SEG_LESSON_PAID = [['', 'Default', '', 'افتراضي'], ['open', 'Open', 'o', 'مفتوح'], ['locked', 'Locked', 'l', 'مغلق']];

const Seg = ({ student, subject, lesson, cur, opts, lang, ro }) => {
  const now = opts === SEG_SUBJECT && cur === 'locked' ? '' : (cur || '');
  // read only: a teacher whose courses the academy opens sees the state, without buttons
  if (ro) { const o = opts.find(([v]) => v === now) || opts[0]; return <span className={`tag ${o[2] === 'o' ? 'ok' : o[2] === 'l' ? 'bad' : ''}`}>{lang === 'ar' ? o[3] : o[1]}</span>; }
  return (
  <span className="seg">
    {opts.map(([v, en, c, ar]) => (
      <form action={setOverride} key={v} style={{ display: 'contents' }}>
        <input type="hidden" name="student_id" value={student} />
        <input type="hidden" name="subject_id" value={subject} />
        {lesson && <input type="hidden" name="lesson_id" value={lesson} />}
        <input type="hidden" name="state" value={v} />
        <button className={now === v ? `on ${c}` : ''} aria-pressed={now === v}>{lang === 'ar' ? ar : en}</button>
      </form>
    ))}
  </span>
  );
};

export default async function Students({ searchParams }) {
  const { sb, user, profile } = await requireViewer();
  const boss = profile.role === 'admin' || profile.role === 'manager';
  const mgr = profile.role === 'manager';
  // money (student fees) is for the admin only; the admin team never sees it
  const money = profile.role === 'admin';
  const sp = await searchParams;
  const { lang, t } = await getT();
  const canOpen = await teacherCollects(sb, profile);
  const showAll = sp?.all === '1';
  const paid = paymentsEnabled();
  let mq = sb.from('subjects').select('id, name, university_id, faculty, level, universities(name, kind, position), lessons(id, title, position)').order('name');
  mq = await scopeSubjects(mq, sb, user, profile);
  const { data: mySubjects } = await mq;
  const term = toEnDigits(String(sp?.q || '')).trim().replace(/[%,()"*\\]/g, '');
  const { data: trackList } = await sb.from('universities').select('id, name, short, kind, position').order('name');
  const tracks = sortTracks(trackList);
  const facs = await getFaculties();
  const pickTrack = tracks.find((u) => u.id === sp?.track) || null;
  let q = sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, faculty, study_year, approval, avatar_path, student_code, must_id, is_test, hidden, created_at, universities(name, kind)').eq('role', 'student').is('removed_at', null).order('created_at', { ascending: false }).limit(60);
  if (pickTrack) q = q.eq('university_id', pickTrack.id);
  if (facs.some((f) => f.key === sp?.fac)) q = q.eq('faculty', sp.fac);
  if (/^(p|[1-4]|sec[1-3]|prep3)$/.test(sp?.year || '')) q = q.eq('study_year', sp.year);
  if (term) q = q.or(`full_name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,student_code.ilike.%${term}%,must_id.ilike.%${term}%`);
  const { data: students } = await q;
  // opening a student here also clears their «جديد» mark
  if (profile.role === 'admin' && /^[0-9a-f-]{36}$/i.test(sp?.s || '')) await sb.from('new_students').delete().eq('student_id', sp.s);
  // «جديد»: students who signed up since round 31 and whose page the admin has not opened yet (the admin only)
  const { data: fresh } = profile.role === 'admin' ? await sb.from('new_students').select('student_id') : { data: [] };
  const isNew = new Set((fresh || []).map((r) => r.student_id));

  let detail = null;
  if (sp?.s) {
    const { data: st } = await sb.from('profiles').select('id, full_name, phone, email, blocked, university_id, faculty, study_year, approval, avatar_path, guardian_name, guardian_phone, school_name, grade, city, student_code, must_id, max_devices, universities(name, kind)').eq('id', sp.s).eq('role', 'student').is('removed_at', null).maybeSingle();
    if (st) {
      let sq = sb.from('subjects').select('id, name, university_id, faculty, level, universities(name, kind), lessons(id, title, position, free_preview)').order('name');
      sq = await scopeSubjects(sq, sb, user, profile);
      const [{ data: subjects }, { data: ovs }, { data: subsc }, { data: devices }, { data: fees }, { data: views }, { data: reqs }] = await Promise.all([
        sq,
        sb.from('access_overrides').select('subject_id, lesson_id, state').eq('student_id', st.id),
        sb.from('subscriptions').select('subject_id, ends_at').eq('student_id', st.id).gte('ends_at', new Date().toISOString()),
        boss ? sb.from('student_devices').select('id, label, first_seen, last_seen, revoked').eq('student_id', st.id).order('last_seen', { ascending: false }) : { data: [] },
        money ? sb.from('student_course_payments').select('subject_id, total, paid, status, note, updated_at').eq('student_id', st.id) : { data: [] },
        sb.from('lesson_views').select('lesson_id, opens, plays, last_at, lessons(title, subject_id)').eq('student_id', st.id).order('last_at', { ascending: false }).limit(40),
        boss ? sb.from('change_requests').select('id, summary, created_at').eq('status', 'pending').contains('payload', { student_id: [st.id] }).order('created_at') : { data: [] },
      ]);
      // by default only the courses of the student's own package (track + faculty/year, or school grade)
      const all = subjects || [];
      const own = st.university_id ? all.filter((s) => inPackage(s, st)) : all;
      const shown = showAll || !st.university_id ? all : own;
      // grouped by university, the student's own track first
      const groups = [];
      for (const s of shown) {
        let g = groups.find((x) => x.id === s.university_id);
        if (!g) groups.push(g = { id: s.university_id, name: trackName(s.universities, t) || t('Other', 'أخرى'), items: [] });
        g.items.push(s);
      }
      groups.sort((a, b) => (b.id === st.university_id) - (a.id === st.university_id) || a.name.localeCompare(b.name));
      detail = { st, subjects: all, groups, ownCount: own.length, otherCount: all.length - own.length, ovs: ovs || [], subsc: subsc || [], devices: devices || [], fees: fees || [], views: views || [], reqs: reqs || [] };
    }
  }

  return (
    <div className="band"><div className="wrap two">
      <div>
        <h2>{t('Students', 'الطلاب')}</h2>
        {mgr && <p className="okmsg small">{t('You can look at everything. Any change you make is sent to the admin for approval.', 'يمكنك الاطلاع على كل شيء، وأي تغيير تجريه يُرسل إلى المدير للموافقة.')}</p>}
        {canOpen ? <EmailAccess subjects={mySubjects || []} /> : <NoOpenNote t={t} />}
        <form className="stufilter" style={{ marginBottom: 14 }}>
          <StudentFind name="q" defaultValue={term} go placeholder={t('Search by university ID, code, name, email or mobile', 'ابحث بالرقم الجامعي أو الكود أو الاسم أو البريد أو الهاتف')} />
          <select name="track" defaultValue={pickTrack?.id || ''} aria-label={t('Package', 'الباقة')}>
            <option value="">{t('All packages', 'كل الباقات')}</option>
            {tracks.map((u) => <option key={u.id} value={u.id}>{trackName(u, t)}</option>)}
          </select>
          {(!pickTrack || pickTrack.kind === 'uni') && (
            <select name="fac" defaultValue={sp?.fac || ''} aria-label={t('Faculty', 'الكلية')}>
              <option value="">{t('All faculties', 'كل الكليات')}</option>
              {facs.map((f) => <option key={f.key} value={f.key}>{facultyLabel(f.key, t, facs)}</option>)}
            </select>
          )}
          <select name="year" defaultValue={sp?.year || ''} aria-label={t('Year', 'السنة')}>
            <option value="">{t('All years', 'كل السنوات')}</option>
            {(pickTrack?.kind === 'school' ? SCHOOL_YEARS : pickTrack?.kind === 'prep' ? ['prep3'] : pickTrack ? UNI_YEARS : [...UNI_YEARS, ...SCHOOL_YEARS, 'prep3']).map((y) => <option key={y} value={y}>{yearLabel(y, t)}</option>)}
          </select>
          <button className="btn sm dark">{t('Show', 'عرض')}</button>
        </form>
        <div className="cards">
          {(students || []).map((s) => (
            <div className={`stu ${s.blocked ? 'off' : ''}`} key={s.id}>
              <div className="top">
                <span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Avatar id={s.id} path={s.avatar_path} name={s.full_name} size={40} /><span><b>{s.full_name}</b> <Link className="small" href={`/staff/students/${s.id}`} dir="ltr">{s.email}</Link><br /><span className="small mut">{s.phone}</span> · <span className="small mut">{packageText(s, s.universities, t)}</span>{s.approval && s.approval !== 'approved' && <> · <span className="tag or">{s.approval === 'pending' ? t('Waiting approval', 'بانتظار الموافقة') : t('Declined', 'مرفوض')}</span></>}{s.student_code && <> · <code className="small">{s.student_code}</code></>}{s.must_id && <> · <span className="small" dir="ltr">ID {s.must_id}</span></>}</span></span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {isNew.has(s.id) && !s.is_test && <span className="tag newtag">{t('New', 'جديد')}</span>}
                  {s.hidden && <span className="tag hidtag">{t('Hidden', 'مخفي')}</span>}
                  {s.is_test && <span className="tag test">TEST</span>}
                  {s.blocked && <span className="tag bad">{t('Banned', 'محظور')}</span>}
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?s=${s.id}${term ? `&q=${encodeURIComponent(term)}` : ''}`}>{t('Manage', 'إدارة')}</Link>
                </span>
              </div>
            </div>
          ))}
          {!students?.length && <p className="mut">{t('No students found.', 'لا يوجد طلاب.')}</p>}
        </div>
      </div>
      <div>
        {!detail ? <p className="panel mut">{t('Select a student.', 'اختر طالبًا.')}</p> : (
          <div className="panel">
            <div className="top" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}><Avatar id={detail.st.id} path={detail.st.avatar_path} name={detail.st.full_name} size={56} /><span><h3 style={{ margin: 0 }}>{detail.st.full_name}</h3><span className="small mut"><Link href={`/staff/students/${detail.st.id}`} dir="ltr">{detail.st.email}</Link> · {detail.st.phone}</span><br /><span className="small">{t('Student code', 'كود الطالب')} <code dir="ltr">{detail.st.student_code}</code>{detail.st.must_id && <> · {t('University ID', 'الرقم الجامعي')} <b dir="ltr">{detail.st.must_id}</b></>}</span></span></span>
              {boss ? (
                <form action={setBlocked}>
                  <input type="hidden" name="student_id" value={detail.st.id} />
                  <input type="hidden" name="blocked" value={detail.st.blocked ? 'false' : 'true'} />
                  {detail.st.blocked ? <button className="btn sm">{t('Lift ban', 'رفع الحظر')}</button>
                    : <ConfirmButton msg={t('Ban this student? They will not be able to use the site until the ban is lifted.', 'حظر هذا الطالب؟ لن يتمكن من استخدام الموقع حتى يُرفع الحظر.')}>{t('Ban from site', 'حظر من الموقع')}</ConfirmButton>}
                </form>
              ) : detail.st.blocked ? <span className="tag bad">{t('Banned', 'محظور')}</span> : null}
            </div>
            <div className="sumry small" style={{ marginTop: 12 }}>
              <span>{t('Track:', 'المسار:')} <b>{packageText(detail.st, detail.st.universities, t) || '—'}</b></span>
              {(detail.st.school_name || detail.st.grade) && <span>{detail.st.universities?.kind === 'school' ? t('School', 'المدرسة') : t('Faculty', 'الكلية')}{t(':', ':')} <b>{[detail.st.school_name, detail.st.grade].filter(Boolean).join(' · ')}</b></span>}
              {detail.st.guardian_phone && <span>{t('Parent or guardian:', 'ولي الأمر:')} <b>{[detail.st.guardian_name, detail.st.guardian_phone].filter(Boolean).join(' · ')}</b></span>}
              {detail.st.city && <span>{t('City:', 'المحافظة:')} <b>{detail.st.city}</b></span>}
            </div>
            <div className="trackbar">
              <span className="small">{showAll || !detail.st.university_id
                ? t('Showing every course.', 'يتم عرض كل الكورسات.')
                : t(`Showing only the ${detail.ownCount} courses of this student's track.`, `يتم عرض ${detail.ownCount} كورس من مسار هذا الطالب فقط.`)}</span>
              {detail.st.university_id && detail.otherCount > 0 && (
                <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/students?s=${detail.st.id}${term ? `&q=${encodeURIComponent(term)}` : ''}${showAll ? '' : '&all=1'}`}>
                  {showAll ? t('Only this track', 'مسار الطالب فقط') : t(`Show all courses (+${detail.otherCount})`, `عرض كل الكورسات (+${detail.otherCount})`)}
                </Link>
              )}
            </div>
            {!detail.groups.length && <p className="small mut">{t('No courses in this track yet.', 'لا توجد كورسات في هذا المسار بعد.')}</p>}
            {detail.groups.map((g) => (
            <div className="trackgroup" key={g.id || 'x'}>
            {(detail.groups.length > 1 || showAll) && <h4 className="tghead">{g.name}{g.id === detail.st.university_id && <span className="tag ok">{t('Student’s track', 'مسار الطالب')}</span>}</h4>}
            {g.items.map((s) => {
              const sOv = detail.ovs.find((o) => o.subject_id === s.id && !o.lesson_id)?.state;
              const subd = detail.subsc.find((x) => x.subject_id === s.id);
              const entered = sOv === 'open' || sOv === 'all' || (paid && subd && sOv !== 'locked');
              const lessonsSorted = (s.lessons || []).sort((a, b) => a.position - b.position);
              const lCur = (l) => {
                const o = detail.ovs.find((x) => x.lesson_id === l.id)?.state;
                if (paid) return o || '';
                return o || (sOv === 'all' || l.free_preview ? 'open' : 'locked');
              };
              const nOpen = lessonsSorted.filter((l) => lCur(l) === 'open').length;
              return (
                <details className="box" key={s.id} open={detail.subjects.length === 1}>
                  <summary>{s.name} {paid && subd ? <span className="tag ok">{t('Subscribed', 'مشترك')}</span> : null}{' '}
                    {sOv === 'all' ? <span className="tag ok">{t('All lessons', 'كل الدروس')}</span>
                      : sOv === 'open' ? <span className="tag ok">{t(`Open · ${nOpen} of ${lessonsSorted.length} lessons`, `مفتوح · ${nOpen} من ${lessonsSorted.length} درس`)}</span>
                      : sOv === 'locked' ? <span className="tag bad">{t('Locked', 'مغلق')}</span> : null}</summary>
                  <div className="acc">
                    <div className="lrow"><b>{t('Course', 'الكورس')}</b><Seg ro={!canOpen} lang={lang} student={detail.st.id} subject={s.id} cur={sOv} opts={paid ? SEG_PAID : SEG_SUBJECT} /></div>
                    {!entered ? <p className="small mut">{t('Open the course first.', 'افتح الكورس أولًا.')}</p>
                      : lessonsSorted.map((l, i) => (
                      <div className="lrow" key={l.id}><span>{i + 1}. {l.title}</span>
                        <Seg ro={!canOpen} lang={lang} student={detail.st.id} subject={s.id} lesson={l.id} cur={lCur(l)} opts={paid ? SEG_LESSON_PAID : SEG_LESSON} /></div>
                    ))}
                  </div>
                </details>
              );
            })}
            </div>
            ))}
            {detail.reqs.length > 0 && (
              <div className="box" style={{ marginTop: 14 }}>
                <b>{t('Waiting for the admin’s approval', 'بانتظار موافقة المدير')}</b>
                <ul className="small" style={{ margin: '6px 0 0', paddingInlineStart: 18 }}>{detail.reqs.map((r) => <li key={r.id}>{r.summary}</li>)}</ul>
              </div>
            )}
            {money && (
              <details className="box" style={{ marginTop: 14 }}>
                <summary>{t('Fees', 'الرسوم')} {detail.fees.length ? <span className="tag">{t(`${detail.fees.filter((f) => f.status === 'paid').length} of ${detail.fees.length} paid in full`, `${detail.fees.filter((f) => f.status === 'paid').length} من ${detail.fees.length} مدفوع بالكامل`)}</span> : null}</summary>
                <div className="acc">
                  <p className="small mut" style={{ marginTop: 0 }}>{t('Amounts are only a record for you. The site takes no money. The student sees “Paid in full” or the amount left.', 'المبالغ سجل لك فقط، والموقع لا يحصّل أي أموال. يرى الطالب «تم السداد بالكامل» أو المبلغ المتبقي.')}</p>
                  {detail.fees.map((f) => {
                    const s = detail.subjects.find((x) => x.id === f.subject_id);
                    return (
                      <div className="lrow" key={f.subject_id}><span>{s?.name || t('Course', 'الكورس')}</span>
                        <span className={`tag ${f.status === 'paid' ? 'ok' : f.status === 'partial' ? 'or' : 'bad'}`}>
                          {f.status === 'paid' ? t('Paid in full', 'تم السداد بالكامل') : t(`Paid ${fmtEGP(f.paid, lang)} of ${fmtEGP(f.total, lang)} · ${fmtEGP(Math.max(0, f.total - f.paid), lang)} left`, `مدفوع ${fmtEGP(f.paid, lang)} من ${fmtEGP(f.total, lang)} · المتبقي ${fmtEGP(Math.max(0, f.total - f.paid), lang)}`)}</span></div>
                    );
                  })}
                  <ActForm action={saveFees} submit={t('Save fees', 'حفظ الرسوم')}>
                    <input type="hidden" name="student_id" value={detail.st.id} />
                    <label className="f">{t('Course', 'الكورس')}<select name="subject_id" required defaultValue="">
                      <option value="" disabled>{t('Choose a course', 'اختر كورسًا')}</option>
                      {detail.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select></label>
                    <div className="row2">
                      <label className="f">{t('Course fee (EGP)', 'رسوم الكورس (جنيه)')}<input name="total" inputMode="decimal" required /></label>
                      <label className="f">{t('Paid so far (EGP)', 'المدفوع حتى الآن (جنيه)')}<input name="paid" inputMode="decimal" required /></label>
                    </div>
                    <label className="f">{t('Note', 'ملاحظة')} <small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={200} /></label>
                  </ActForm>
                </div>
              </details>
            )}
            {boss && (
              <details className="box" style={{ marginTop: 14 }}>
                <summary>{t('Devices', 'الأجهزة')} <span className="tag">{detail.devices.filter((d) => !d.revoked).length} {t('of', 'من')} {detail.st.max_devices}</span></summary>
                <div className="acc">
                  {!detail.devices.length && <p className="small mut">{t('No device yet. A device is added the first time the student opens a course page.', 'لا يوجد جهاز بعد. يُضاف الجهاز أول مرة يفتح فيها الطالب صفحة كورس.')}</p>}
                  {detail.devices.map((d) => (
                    <div className="lrow" key={d.id}>
                      <span>{d.label || t('Device', 'جهاز')} <span className="small mut">· {t('first', 'أول مرة')} {cairo(d.first_seen, lang)} · {t('last', 'آخر مرة')} {cairo(d.last_seen, lang)}</span> {d.revoked && <span className="tag bad">{t('Removed', 'محذوف')}</span>}</span>
                      <span style={{ display: 'flex', gap: 6 }}>
                        {!d.revoked && (
                          <form action={removeDevice}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={detail.st.id} />
                            <ConfirmButton msg={t('Sign this device out and keep it out?', 'تسجيل خروج هذا الجهاز ومنعه من الدخول؟')}>{t('Remove', 'إزالة')}</ConfirmButton></form>
                        )}
                        <form action={removeDevice}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="student_id" value={detail.st.id} /><input type="hidden" name="mode" value="forget" />
                          <ConfirmButton className="btn sm ghost" msg={t('Delete this device from the list? It may sign in again if there is room.', 'حذف هذا الجهاز من القائمة؟ قد يسجّل الدخول مرة أخرى إذا كان هناك مكان.')}>{t('Forget', 'نسيان')}</ConfirmButton></form>
                      </span>
                    </div>
                  ))}
                  <form action={setDeviceLimit} className="inline-f" style={{ marginTop: 10 }}>
                    <input type="hidden" name="student_id" value={detail.st.id} />
                    <label className="f" style={{ margin: 0 }}>{t('Devices allowed', 'عدد الأجهزة المسموح')}<input name="max_devices" type="number" min={1} max={10} defaultValue={detail.st.max_devices} style={{ width: 90 }} /></label>
                    <button className="btn sm">{mgr ? t('Ask the admin', 'إرسال إلى المدير') : t('Save', 'حفظ')}</button>
                  </form>
                  <ActForm action={resetDevices} submit={mgr ? t('Ask the admin to reset all devices', 'طلب إعادة ضبط كل الأجهزة من المدير') : t('Reset all devices', 'إعادة ضبط كل الأجهزة')} btn="btn sm ghost" style={{ marginTop: 10 }}
                    confirm={t('Reset all devices of this student? Every device is cleared and they are signed out, then they sign in again and the new devices are counted from zero.', 'إعادة ضبط كل أجهزة هذا الطالب؟ ستُمسح كل الأجهزة المسجلة ويخرج من الموقع، ثم يسجل الدخول من جديد وتُحسب الأجهزة من الصفر.')}>
                    <input type="hidden" name="student_id" value={detail.st.id} />
                  </ActForm>
                </div>
              </details>
            )}
            <details className="box" style={{ marginTop: 14 }}>
              <summary>{t('Lessons watched', 'الدروس التي شاهدها')} <span className="tag">{detail.views.length}</span></summary>
              <div className="acc">
                {!detail.views.length && <p className="small mut">{t('No lesson opened yet.', 'لم يفتح أي درس بعد.')}</p>}
                {detail.views.map((v) => (
                  <div className="lrow" key={v.lesson_id}><span>{v.lessons?.title || t('Lesson', 'درس')}</span>
                    <span className="small mut">{t(`opened ${v.opens}× · played ${v.plays}× · last`, `فُتح ${v.opens} مرة · شُغّل ${v.plays} مرة · آخر مرة`)} {cairo(v.last_at, lang)}</span></div>
                ))}
              </div>
            </details>
          </div>
        )}
      </div>
    </div></div>
  );
}
