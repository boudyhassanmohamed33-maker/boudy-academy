import Link from 'next/link';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { fmtEGP, cairo, cairoDate } from '@/lib/util';
import { roleLabel } from '@/lib/roles';
import { MGR_PERMS, mgrOn } from '@/lib/mgr';
import { dayName, clock, hoursText } from '@/lib/shifts';

// round 31: one account's details, opened under its row on «الحسابات» (admin only; the page checks first).
// Read-only: what the account can do, its money, its hours and its data, grouped in calm boxes.
const safe = (p) => Promise.resolve(p).then((r) => r || { data: null }).catch(() => ({ data: null }));

export default async function AccountDetails({ sb, id, lang, t }) {
  const ad = supabaseAdmin();
  const { data: p } = await safe(ad.from('profiles').select('*, universities(name, kind)').eq('id', id).maybeSingle());
  if (!p) return <p className="mut" style={{ margin: 0 }}>{t('This account could not be loaded.', 'تعذر تحميل بيانات هذا الحساب.')}</p>;
  const student = p.role === 'student';
  const staff = ['assistant', 'teacher', 'manager', 'sales'].includes(p.role);
  const money = (n) => fmtEGP(Math.round((Number(n) || 0) * 100) / 100, lang);
  const Row = ({ k, children }) => (children === null || children === undefined || children === '' ? null : <div className="accd-r"><span>{k}</span><b dir="auto">{children}</b></div>);
  const Box = ({ title, children }) => <section className="accd-box"><h4>{title}</h4>{children}</section>;

  const status = p.removed_at ? t('Removed', 'محذوف من القائمة')
    : p.blocked ? (student ? t('Banned', 'محظور') : t('Suspended', 'موقوف')) : t('Active', 'نشط');
  const basic = (
    <Box title={t('Account details', 'البيانات الأساسية')}>
      <Row k={t('Name', 'الاسم')}>{p.full_name || '—'}</Row>
      <Row k={t('Sign-in email', 'بريد تسجيل الدخول')}><span dir="ltr">{p.email || '—'}</span></Row>
      <Row k={t('Mobile', 'الهاتف')}>{p.phone ? <span dir="ltr">{p.phone}</span> : null}</Row>
      <Row k={t('WhatsApp', 'واتساب')}>{p.whatsapp ? <span dir="ltr">{p.whatsapp}</span> : null}</Row>
      <Row k={t('Code', 'الكود')}>{p.student_code ? <code dir="ltr">{p.student_code}</code> : null}</Row>
      <Row k={t('University ID', 'الرقم الجامعي')}>{p.must_id ? <b dir="ltr">{p.must_id}</b> : null}</Row>
      <Row k={t('Job', 'الوظيفة')}>{student ? t('Student', 'طالب') : roleLabel(p, lang)}</Row>
      {student && <Row k={t('Track', 'المسار')}>{p.universities?.name || null}</Row>}
      {student && <Row k={t('Faculty', 'الكلية')}>{p.faculty || null}</Row>}
      {student && <Row k={t('School', 'المدرسة')}>{p.school_name || null}</Row>}
      {student && <Row k={t('Year', 'السنة الدراسية')}>{p.study_year || p.grade || null}</Row>}
      <Row k={t('City', 'المدينة')}>{p.city || null}</Row>
      {student && <Row k={t('Guardian', 'ولي الأمر')}>{[p.guardian_name, p.guardian_phone].filter(Boolean).join(' · ') || null}</Row>}
      {student && <Row k={t('Parent email', 'بريد ولي الأمر')}>{p.parent_email ? <span dir="ltr">{p.parent_email}</span> : null}</Row>}
      <Row k={t('Status', 'الحالة')}>{status}{p.is_test ? ' · TEST' : ''}</Row>
      <Row k={t('Joined', 'تاريخ التسجيل')}>{p.created_at ? cairoDate(p.created_at, lang) : null}</Row>
      {p.removed_at && <Row k={t('Removed on', 'تاريخ الإزالة')}>{cairoDate(p.removed_at, lang)}</Row>}
    </Box>
  );

  if (student) {
    const [{ data: acc }, { data: fees }, { count: waiting }, { data: devs }, { count: exams }, { data: qs }, { data: resets }] = await Promise.all([
      safe(ad.from('access_overrides').select('subject_id, lesson_id, state, subjects(name)').eq('student_id', id).limit(500)),
      safe(ad.from('student_course_payments').select('subject_id, total, paid, subjects(name)').eq('student_id', id).limit(200)),
      safe(ad.from('access_requests').select('id', { count: 'exact', head: true }).eq('student_id', id).in('status', ['new', 'contacted'])),
      safe(ad.from('student_devices').select('id, revoked, last_seen').eq('student_id', id).limit(50)),
      safe(ad.from('exam_attempts').select('id', { count: 'exact', head: true }).eq('student_id', id).neq('status', 'in_progress')),
      safe(ad.from('quest_state').select('best_score').eq('student_id', id).limit(100)),
      safe(ad.from('device_resets').select('created_at, devices_removed, by:profiles!device_resets_reset_by_fkey(full_name)').eq('student_id', id).order('created_at', { ascending: false }).limit(1)),
    ]);
    const lastReset = (resets || [])[0];
    const courses = {};
    (acc || []).forEach((a) => {
      const c = (courses[a.subject_id] ||= { name: a.subjects?.name || '—', state: null, lessons: 0 });
      if (a.lesson_id) { if (a.state !== 'locked') c.lessons++; } else c.state = a.state;
    });
    const list = Object.values(courses).filter((c) => c.state || c.lessons).sort((a, b) => a.name.localeCompare(b.name));
    const owed = (fees || []).reduce((n, f) => n + Math.max(0, Number(f.total) - Number(f.paid)), 0);
    const activeDevs = (devs || []).filter((d) => !d.revoked);
    const lastSeen = activeDevs.map((d) => d.last_seen).filter(Boolean).sort().pop();
    const best = Math.max(0, ...(qs || []).map((q) => Number(q.best_score) || 0));
    const stateText = (c) => (c.state === 'all' ? t('Whole course open', 'مفتوح بالكامل')
      : c.state === 'open' ? t(`Open · ${c.lessons} lectures`, `مفتوح · ${c.lessons} محاضرة`)
      : c.state === 'locked' ? t('Locked', 'مغلق') : t(`${c.lessons} lectures open`, `${c.lessons} محاضرة مفتوحة`));
    return (
      <div className="accd-grid">
        {basic}
        <Box title={t('Courses', 'الكورسات')}>
          {!list.length ? <p className="small mut" style={{ margin: 0 }}>{t('No course opened for this student yet.', 'لم يُفتح أي كورس لهذا الطالب بعد.')}</p>
            : list.map((c, i) => <Row key={i} k={c.name}><span className={c.state === 'locked' ? 'accd-off' : ''}>{stateText(c)}</span></Row>)}
        </Box>
        <Box title={t('Money', 'المصروفات')}>
          {!(fees || []).length ? <p className="small mut" style={{ margin: 0 }}>{t('No fees recorded.', 'لا توجد مصروفات مسجلة.')}</p>
            : (fees || []).map((f) => <Row key={f.subject_id} k={f.subjects?.name || '—'}>{money(f.paid)} / {money(f.total)}</Row>)}
          {(fees || []).length > 0 && <Row k={t('Still owed', 'المتبقي عليه')}>{money(owed)}</Row>}
        </Box>
        <Box title={t('Activity', 'النشاط')}>
          <Row k={t('Requests waiting', 'طلبات في الانتظار')}>{waiting ?? 0}</Row>
          <Row k={t('Devices in use', 'الأجهزة المستخدمة')}>{`${activeDevs.length}${p.max_devices ? ` / ${p.max_devices}` : ''}`}</Row>
          <Row k={t('Last seen on a device', 'آخر ظهور على جهاز')}>{lastSeen ? cairo(lastSeen, lang) : null}</Row>
          <Row k={t('Last device reset', 'آخر إعادة ضبط للأجهزة')}>{lastReset ? `${cairo(lastReset.created_at, lang)} · ${lastReset.by?.full_name || t('Admin', 'المدير')}` : null}</Row>
          <Row k={t('Exams taken', 'اختبارات أنهاها')}>{exams ?? 0}</Row>
          <Row k={t('Best game score', 'أعلى نتيجة في اللعبة')}>{best}</Row>
          {!p.removed_at && <p className="accd-links"><Link href={`/staff/students/${p.id}`}>{t('Open the student page', 'فتح صفحة الطالب')}</Link></p>}
        </Box>
      </div>
    );
  }

  if (!staff) return <div className="accd-grid">{basic}</div>;

  const now = Date.now();
  const d30 = new Date(now - 30 * 864e5);
  const day = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const [{ data: subs }, { data: perm }, { data: mp }, { data: shifts }, { data: act }, earn, { data: tasks }, { data: shares }, { data: terms }, tacc, { data: pres }] = await Promise.all([
    safe(ad.from('staff_subjects').select('subject_id, subjects(name)').eq('staff_id', id).limit(200)),
    safe(ad.from('staff_permissions').select('can_upload_pdf, can_grade, can_upload_video, session_price').eq('staff_id', id).maybeSingle()),
    safe(ad.from('manager_perms').select('perms').eq('staff_id', id).maybeSingle()),
    safe(ad.from('staff_shifts').select('dow, start_min, end_min').eq('staff_id', id).order('dow').order('start_min')),
    safe(ad.from('staff_activity').select('day, minutes').eq('staff_id', id).gte('day', day(d30)).limit(40)),
    safe(sb.rpc('assistant_earnings', { p_staff: id, p_from: d30.toISOString(), p_to: new Date(now + 6e4).toISOString() })),
    safe(ad.from('staff_tasks').select('status, amount').eq('assignee', id).limit(1000)),
    p.role === 'teacher' ? safe(ad.from('revenue_shares').select('staff_id, subject_id, teacher_percent').is('subject_id', null)) : { data: null },
    p.role === 'teacher' ? safe(ad.from('teacher_terms').select('collects_self, settle_on').eq('staff_id', id).maybeSingle()) : { data: null },
    p.role === 'teacher' ? safe(sb.rpc('teacher_account', { p_teacher: id })) : { data: null },
    safe(ad.from('staff_presence').select('last_seen, session_minutes').eq('staff_id', id).maybeSingle()),
  ]);
  const e = earn?.data?.[0] || {};
  const today = day(new Date(now));
  const d7 = day(new Date(now - 6 * 864e5));
  const mins = (from) => (act || []).filter((a) => String(a.day) >= from).reduce((n, a) => n + (Number(a.minutes) || 0), 0);
  const courseNames = (subs || []).map((s) => s.subjects?.name).filter(Boolean).sort();
  const open = (tasks || []).filter((x) => ['open', 'returned'].includes(x.status)).length;
  const toCheck = (tasks || []).filter((x) => x.status === 'done').length;
  const approved = (tasks || []).filter((x) => x.status === 'approved');
  const sharePct = p.role === 'teacher'
    ? Number((shares || []).find((x) => x.staff_id === id)?.teacher_percent ?? (shares || []).find((x) => !x.staff_id)?.teacher_percent ?? 70)
    : null;
  const ta = tacc?.data?.[0] || null;
  const On = ({ on, children }) => <span className={`accd-tag${on ? ' on' : ''}`}>{on ? '✓' : '✕'} {children}</span>;

  return (
    <div className="accd-grid">
      {basic}
      <Box title={t('Permissions', 'الصلاحيات')}>
        {p.role === 'manager' ? (
          <div className="accd-tags">{MGR_PERMS.map((x) => <On key={x.key} on={mgrOn(mp?.perms, x.key)}>{t(x.en, x.ar)}</On>)}</div>
        ) : (
          <>
            <Row k={t('Courses', 'الكورسات')}>{courseNames.length ? courseNames.join('، ') : p.role === 'assistant' ? t('All courses', 'كل الكورسات') : p.role === 'teacher' ? t('No courses assigned', 'لا توجد كورسات مسندة') : null}</Row>
            {p.role === 'assistant' && (
              <div className="accd-tags">
                <On on>{t('Answer chats', 'الرد على المحادثات')}</On>
                <On on={!!perm?.can_upload_pdf}>{t('Lecture and solution PDFs', 'ملفات PDF للمحاضرات والحلول')}</On>
                <On on={!!perm?.can_grade}>{t('Grade written answers', 'تصحيح الإجابات المكتوبة')}</On>
                <On on={!!perm?.can_upload_video}>{t('Solution videos', 'فيديوهات الحل')}</On>
              </div>
            )}
            {p.role === 'teacher' && <p className="small mut" style={{ margin: '6px 0 0' }}>{t('A teacher manages their own courses, exams and chats.', 'المدرس يدير كورساته واختباراته ومحادثاته.')}</p>}
            {p.role === 'sales' && <p className="small mut" style={{ margin: '6px 0 0' }}>{t('Sales pages only.', 'صفحات المبيعات فقط.')}</p>}
          </>
        )}
        {!p.removed_at && <p className="accd-links"><Link href={`/staff/team?edit=${p.id}`}>{t('Edit on the Team page', 'تعديل من صفحة الفريق')}</Link></p>}
      </Box>
      <Box title={t('Money', 'الفلوس')}>
        <Row k={t('Balance now', 'الرصيد الحالي')}>{money(e.balance)}</Row>
        <Row k={t('Earned in total', 'إجمالي المكتسب')}>{money(e.total_earned)}</Row>
        <Row k={t('Paid in total', 'إجمالي المصروف')}>{`${money(e.total_paid)} · ${e.payouts ?? 0} ${t('payouts', 'مرة')}`}</Row>
        {p.role === 'assistant' && <Row k={t('Price per session', 'سعر الجلسة')}>{perm?.session_price != null ? money(perm.session_price) : `${money(e.price)} · ${t('general', 'العام')}`}</Row>}
        <Row k={t('Tasks', 'المهام')}>{t(`${open} open · ${toCheck} to check · ${approved.length} accepted`, `${open} مفتوحة · ${toCheck} للمراجعة · ${approved.length} مقبولة`)}</Row>
        {p.role === 'teacher' && <>
          <Row k={t('Teacher share', 'نسبة المدرس')}>{`${sharePct}%`}</Row>
          <Row k={t('Who collects', 'من يحاسب الطلاب')}>{terms?.collects_self ? t('The teacher', 'المدرس بنفسه') : t('The academy', 'الأكاديمية')}</Row>
          {ta && <Row k={t('Opened for students', 'قيمة ما فُتح للطلاب')}>{money(ta.sales_total)}</Row>}
          {ta && <Row k={t("Teacher's share so far", 'نصيب المدرس حتى الآن')}>{money(ta.teacher_earned)}</Row>}
          {ta && <Row k={t('Account with the academy', 'الحساب مع الأكاديمية')}>{Number(ta.balance) > 0 ? t(`The academy owes ${money(ta.balance)}`, `على الأكاديمية ${money(ta.balance)}`) : Number(ta.balance) < 0 ? t(`The teacher owes ${money(-ta.balance)}`, `على المدرس ${money(-ta.balance)}`) : t('Settled', 'لا يوجد فرق')}</Row>}
        </>}
        <p className="accd-links"><Link href={`/staff/pay?who=${p.id}`}>{t('Team pay', 'مستحقات الفريق')}</Link>{p.role === 'teacher' && <> · <Link href="/staff/finance">{t('Finances', 'المعاملات المالية')}</Link></>}</p>
      </Box>
      <Box title={t('Hours', 'الساعات')}>
        <Row k={t('Last seen', 'آخر ظهور')}>{pres?.last_seen ? cairo(pres.last_seen, lang) : t('Not seen yet', 'لم يظهر بعد')}</Row>
        {pres?.last_seen && <Row k={t('Last visit lasted', 'مدة آخر دخول')}>{pres.session_minutes ? t(`${pres.session_minutes} min`, `${pres.session_minutes} دقيقة`) : t('Not recorded yet', 'لم تُسجل بعد')}</Row>}
        <Row k={t('Active today', 'نشط اليوم')}>{hoursText(mins(today), t)}</Row>
        <Row k={t('Active in 7 days', 'نشط في 7 أيام')}>{hoursText(mins(d7), t)}</Row>
        <Row k={t('Active in 30 days', 'نشط في 30 يومًا')}>{hoursText(mins(day(d30)), t)}</Row>
        {['assistant', 'teacher'].includes(p.role) && <Row k={t('Chats answered in 30 days', 'محادثات رد عليها في 30 يومًا')}>{`${e.answered ?? 0}${e.avg_response_sec ? ` · ${t('average reply', 'متوسط الرد')} ${Math.max(1, Math.round(e.avg_response_sec / 60))} ${t('min', 'دقيقة')}` : ''}`}</Row>}
        <div className="accd-sub">{t('Working hours', 'مواعيد العمل')}</div>
        {!(shifts || []).length ? <p className="small mut" style={{ margin: 0 }}>{t('No working hours set.', 'لا توجد مواعيد عمل محددة.')}</p>
          : (shifts || []).map((s, i) => <Row key={i} k={dayName(s.dow, t)}><span dir="ltr">{clock(s.start_min)} – {clock(s.end_min)}</span></Row>)}
      </Box>
    </div>
  );
}
