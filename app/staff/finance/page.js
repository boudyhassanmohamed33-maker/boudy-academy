import Link from 'next/link';
import { requireTeacher } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mySubjectIds } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { fmtEGP } from '@/lib/util';
import { priceNow } from '@/components/PriceTag';
import { trackName } from '@/lib/tracks';
import ShareForm from './ShareForm';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Finances' };

const DAY = 86400000;
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// Finances. The admin sees every teacher and assistant and sets the teacher's share;
// a teacher sees only their own courses and what they earn from each lesson.
export default async function Finance() {
  const { sb, user, profile } = await requireTeacher();
  const { lang, t } = await getT();
  const admin = profile.role === 'admin';
  const ad = supabaseAdmin();
  const mine = admin ? null : await mySubjectIds(sb, user, profile);
  const NONE = ['00000000-0000-0000-0000-000000000000'];
  const scope = (q, col = 'id') => (mine ? q.in(col, mine.length ? mine : NONE) : q);
  const now = new Date().toISOString();
  const [{ data: subjects }, { data: lessons }, { data: ovs }, { data: subsNow }, { data: pays }, { data: hidden }, { data: shares }, { data: links }, { data: teachers }] = await Promise.all([
    scope(ad.from('subjects').select('id, name, teacher_id, month_price, discount_on, discount_price, universities(name, kind)').order('name')),
    scope(ad.from('lessons').select('id, subject_id, position, title, price, discount_on, discount_price').order('position'), 'subject_id'),
    scope(ad.from('access_overrides').select('student_id, subject_id, lesson_id, state').limit(50000), 'subject_id'),
    scope(ad.from('subscriptions').select('student_id, subject_id').lte('starts_at', now).gte('ends_at', now).limit(50000), 'subject_id'),
    scope(ad.from('student_course_payments').select('student_id, subject_id, paid').limit(50000), 'subject_id'),
    ad.from('profiles').select('id').eq('role', 'student').or('is_test.eq.true,blocked.eq.true,removed_at.not.is.null').limit(5000),
    ad.from('revenue_shares').select('staff_id, subject_id, teacher_percent'),
    ad.from('staff_subjects').select('staff_id, subject_id, profiles(role)'),
    ad.from('profiles').select('id, full_name').eq('role', 'teacher').order('full_name'),
  ]);
  const skip = new Set((hidden || []).map((p) => p.id));
  const tName = Object.fromEntries((teachers || []).map((x) => [x.id, x.full_name || t('Teacher', 'مدرس')]));
  // the teacher(s) of a course: teachers linked to it, else its owner if that person is a teacher
  const linked = {};
  for (const l of links || []) if (l.profiles?.role === 'teacher') (linked[l.subject_id] ||= []).push(l.staff_id);
  const teachersOf = (s) => linked[s.id] || (tName[s.teacher_id] ? [s.teacher_id] : []);
  // shares: course > teacher > default (70)
  const def = Number((shares || []).find((x) => !x.staff_id && !x.subject_id)?.teacher_percent ?? 70);
  const tShare = Object.fromEntries((shares || []).filter((x) => x.staff_id).map((x) => [x.staff_id, Number(x.teacher_percent)]));
  const cShare = Object.fromEntries((shares || []).filter((x) => x.subject_id).map((x) => [x.subject_id, Number(x.teacher_percent)]));
  const pctOf = (s, tid) => cShare[s.id] ?? (tid && tShare[tid] !== undefined ? tShare[tid] : def);

  // students per course (whole course open or a subscription) and per lesson (plus lessons opened one by one)
  const lockedC = new Set((ovs || []).filter((o) => o.state === 'locked' && !o.lesson_id).map((o) => `${o.student_id}:${o.subject_id}`));
  const inCourse = {}, whole = {}, oneByOne = {};
  const add = (m, k, v) => (m[k] ||= new Set()).add(v);
  for (const o of ovs || []) {
    if (skip.has(o.student_id) || lockedC.has(`${o.student_id}:${o.subject_id}`)) continue;
    if (!o.lesson_id && (o.state === 'open' || o.state === 'all')) add(inCourse, o.subject_id, o.student_id);
    if (!o.lesson_id && o.state === 'all') add(whole, o.subject_id, o.student_id);
    if (o.lesson_id && o.state === 'open') add(oneByOne, o.lesson_id, o.student_id);
  }
  for (const s of subsNow || []) if (!skip.has(s.student_id) && !lockedC.has(`${s.student_id}:${s.subject_id}`)) { add(inCourse, s.subject_id, s.student_id); add(whole, s.subject_id, s.student_id); }
  const collected = {};
  for (const p of pays || []) if (!skip.has(p.student_id)) collected[p.subject_id] = (collected[p.subject_id] || 0) + Number(p.paid || 0);
  const lessonsOf = (lessons || []).reduce((m, l) => { (m[l.subject_id] ||= []).push(l); return m; }, {});
  const lp = (l) => priceNow({ month_price: l.price, discount_on: l.discount_on, discount_price: l.discount_price });
  const openTo = (l) => new Set([...(whole[l.subject_id] || []), ...(oneByOne[l.id] || [])]).size;

  // one row per course and teacher (a course with two teachers is split equally)
  const rows = [];
  for (const s of subjects || []) {
    const ts = teachersOf(s);
    const split = ts.length || 1;
    for (const tid of ts.length ? ts : [null]) {
      const pct = tid ? pctOf(s, tid) : 0;
      const got = r2((collected[s.id] || 0) / split);
      const expected = r2((lessonsOf[s.id] || []).reduce((a, l) => a + lp(l) * openTo(l), 0) / split);
      rows.push({ s, tid, pct, split, students: inCourse[s.id]?.size || 0, got, teacher: r2(got * pct / 100), expected, expTeacher: r2(expected * pct / 100) });
    }
  }
  const visible = admin ? rows : rows.filter((x) => x.tid === user.id);
  const byTeacher = visible.reduce((m, x) => { (m[x.tid || 'academy'] ||= []).push(x); return m; }, {});
  const sum = (list, k) => r2(list.reduce((a, x) => a + x[k], 0));
  const money = (n) => fmtEGP(r2(n), lang);

  // assistants and the admin team: what they did and what they are owed (admin only)
  let staffRows = [];
  if (admin) {
    const since30 = new Date(Date.now() - 30 * DAY).toISOString();
    const [{ data: team }, { data: ledger }, { data: waits }, { data: ups }] = await Promise.all([
      ad.from('profiles').select('id, full_name, role').in('role', ['assistant', 'manager']).eq('blocked', false).order('full_name'),
      ad.from('pay_ledger').select('staff_id, kind, amount').limit(100000),
      ad.from('chat_waits').select('answered_by').gte('answered_at', since30).not('answered_by', 'is', null).limit(50000),
      ad.from('assistant_uploads').select('staff_id, status').limit(20000),
    ]);
    staffRows = (team || []).map((m) => {
      const l = (ledger || []).filter((x) => x.staff_id === m.id);
      const k = (kind) => r2(l.filter((x) => x.kind === kind).reduce((a, x) => a + Number(x.amount), 0));
      const n = (kind) => l.filter((x) => x.kind === kind).length;
      const minus = k('late') + k('noreply') + k('deduction');
      const earned = r2(k('session') + k('bonus') - minus);
      return {
        m, sessions: n('session'), sessionsAmt: k('session'), bonus: k('bonus'), minus: r2(minus), paid: k('payout'), owed: r2(earned - k('payout')),
        replies: (waits || []).filter((w) => w.answered_by === m.id).length, uploads: (ups || []).filter((u) => u.staff_id === m.id).length,
      };
    });
  }
  const owedAll = r2(staffRows.reduce((a, x) => a + Math.max(0, x.owed), 0));
  const roleName = (r) => (r === 'manager' ? t('Admin assistant', 'مساعد إداري') : t('Scientific assistant', 'مساعد علمي'));

  const CourseTable = ({ list, academy }) => (
    <div className="tablewrap"><table className="acct">
      <thead><tr>
        <th>{t('Course', 'الكورس')}</th><th>{t('Students', 'الطلاب')}</th><th>{t('Collected', 'المحصّل')}</th>
        {!academy && <><th>{t('Teacher %', 'نسبة المدرس')}</th><th>{t('Teacher', 'المدرس')}</th></>}<th>{t('Academy', 'الأكاديمية')}</th>
        {admin && !academy && <th>{t('Course share', 'نسبة الكورس')}</th>}
      </tr></thead>
      <tbody>{list.map((x) => (
        <tr key={`${x.s.id}:${x.tid}`}>
          <td><b>{x.s.name}</b><br /><span className="small mut">{trackName(x.s.universities, t)}{x.split > 1 ? ` · ${t('shared by', 'مشترك بين')} ${x.split}` : ''}</span></td>
          <td>{x.students}</td><td>{money(x.got)}</td>
          {!academy && <><td>{x.pct}%</td><td>{money(x.teacher)}</td></>}<td>{money(x.got - x.teacher)}</td>
          {admin && !academy && <td><ShareForm scope="course" target={x.s.id} value={cShare[x.s.id]} placeholder={`${tShare[x.tid] ?? def}`} /></td>}
        </tr>
      ))}</tbody>
    </table></div>
  );
  const LessonTable = ({ x }) => {
    const ls = lessonsOf[x.s.id] || [];
    if (!ls.length) return <p className="small mut">{t('No lessons yet.', 'لا توجد دروس بعد.')}</p>;
    return (
      <div className="tablewrap"><table className="acct">
        <thead><tr><th>{t('Lesson', 'الدرس')}</th><th>{t('Price', 'السعر')}</th><th>{t('Open to', 'مفتوح لـ')}</th><th>{t('Value', 'القيمة')}</th><th>{t('Teacher earns', 'ربح المدرس')}</th><th>{t('Academy', 'الأكاديمية')}</th></tr></thead>
        <tbody>{ls.map((l) => {
          const v = r2(lp(l) * openTo(l) / x.split);
          const te = r2(v * x.pct / 100);
          return (
            <tr key={l.id}>
              <td>{l.position}. {l.title}</td><td>{lp(l) ? money(lp(l)) : t('Free', 'مجاني')}</td><td>{openTo(l)}</td>
              <td>{money(v)}</td><td>{money(te)}</td><td>{money(v - te)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
    );
  };

  const teacherIds = Object.keys(byTeacher).filter((k) => k !== 'academy');
  const allRows = visible.filter((x) => x.tid);
  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1100 }}>
      <h2>{t('Finances', 'المعاملات المالية')}</h2>
      <p className="mut small">
        {t(`Collected = payments recorded on each student. Value = lesson price × students it is open to. The teacher gets their percentage and the academy keeps the rest. Default: ${def}% teacher, ${r2(100 - def)}% academy.`,
          `المحصّل = المدفوعات المسجلة لكل طالب. القيمة = سعر الدرس × عدد الطلاب المفتوح لهم. يحصل المدرس على نسبته والباقي للأكاديمية. الافتراضي: ${def}% للمدرس و${r2(100 - def)}% للأكاديمية.`)}
        {!admin && ` ${t('You set each lesson\'s price on the lesson page; the academy sets the percentage.', 'تحدد سعر كل درس من صفحة الدرس، وتحدد الأكاديمية النسبة.')}`}
      </p>

      <div className="finsum">
        <div><b>{money(sum(allRows, 'got'))}</b><span>{t('Collected', 'المحصّل')}</span></div>
        <div><b>{money(sum(allRows, 'teacher'))}</b><span>{admin ? t('Teachers\' share', 'نصيب المدرسين') : t('Your earnings', 'أرباحك')}</span></div>
        <div><b>{money(sum(allRows, 'expTeacher'))}</b><span>{admin ? t('Teachers\' share of lesson value', 'نصيب المدرسين من قيمة الدروس') : t('Your share of lesson value', 'نصيبك من قيمة الدروس')}</span></div>
        {admin && <div><b>{money(sum(allRows, 'got') - sum(allRows, 'teacher') + sum(byTeacher.academy || [], 'got'))}</b><span>{t('Academy share', 'نصيب الأكاديمية')}</span></div>}
        {admin && <div><b>{money(owedAll)}</b><span>{t('Owed to assistants', 'مستحق للمساعدين')}</span></div>}
      </div>

      {admin && (
        <div className="panel">
          <b>{t('Academy default for teachers', 'النسبة الافتراضية للمدرسين')}</b>{' '}
          <ShareForm scope="default" value={def} />
          <p className="small mut" style={{ margin: '6px 0 0' }}>{t('A teacher\'s own percentage replaces the default, and a course\'s percentage replaces the teacher\'s. Leave a box empty to use the wider one.', 'نسبة المدرس تحل محل الافتراضية، ونسبة الكورس تحل محل نسبة المدرس. اترك الخانة فارغة لاستخدام النسبة الأعم.')}</p>
        </div>
      )}

      <h3 style={{ marginTop: 22 }}>{admin ? t('Teachers', 'المدرسون') : t('My courses', 'كورساتي')}</h3>
      {!teacherIds.length && <p className="mut">{admin ? t('No teachers with courses yet.', 'لا يوجد مدرسون لديهم كورسات بعد.') : t('No courses of yours yet.', 'لا توجد كورسات لك بعد.')}</p>}
      {teacherIds.map((tid) => {
        const list = byTeacher[tid];
        return (
          <div className="panel finteacher" key={tid}>
            <div className="hd">
              <span><b>{tName[tid] || t('Teacher', 'مدرس')}</b> <span className="small mut">· {list.reduce((a, x) => a + x.students, 0)} {t('students', 'طالب')} · {money(sum(list, 'teacher'))} {t('earned', 'أرباح')}</span></span>
              {admin && <span className="small">{t('Teacher %', 'نسبة المدرس')} <ShareForm scope="teacher" target={tid} value={tShare[tid]} placeholder={`${def}`} /></span>}
            </div>
            <CourseTable list={list} />
            {list.map((x) => (
              <details key={x.s.id}><summary>{t('Lessons', 'الدروس')}: {x.s.name}</summary><LessonTable x={x} /></details>
            ))}
          </div>
        );
      })}

      {admin && !!byTeacher.academy?.length && (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Courses you teach (all to the academy)', 'كورسات تدرّسها بنفسك (بالكامل للأكاديمية)')}</h3>
          <div className="panel"><CourseTable list={byTeacher.academy} academy /></div>
        </>
      )}

      {admin && (
        <>
          <h3 style={{ marginTop: 22 }}>{t('Assistants', 'المساعدون')}</h3>
          {!staffRows.length ? <p className="mut">{t('No assistants yet.', 'لا يوجد مساعدون بعد.')}</p> : (
            <div className="tablewrap"><table className="acct">
              <thead><tr>
                <th>{t('Name', 'الاسم')}</th><th>{t('Sessions', 'الجلسات')}</th><th>{t('Replies (30 days)', 'الردود (30 يومًا)')}</th><th>{t('Uploads', 'الرفع')}</th>
                <th>{t('Bonuses', 'المكافآت')}</th><th>{t('Deductions', 'الخصومات')}</th><th>{t('Paid', 'المدفوع')}</th><th>{t('Owed', 'المستحق')}</th>
              </tr></thead>
              <tbody>{staffRows.map((x) => (
                <tr key={x.m.id}>
                  <td><Link href={`/staff/pay?who=${x.m.id}`}><b>{x.m.full_name || t('Member', 'عضو')}</b></Link><br /><span className="small mut">{roleName(x.m.role)}</span></td>
                  <td>{x.sessions} · {money(x.sessionsAmt)}</td><td>{x.replies}</td><td>{x.uploads}</td>
                  <td>{money(x.bonus)}</td><td>{money(x.minus)}</td><td>{money(x.paid)}</td><td><b>{money(x.owed)}</b></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}
    </div></div>
  );
}
