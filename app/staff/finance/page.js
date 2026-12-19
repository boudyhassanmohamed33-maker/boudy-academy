import Link from 'next/link';
import ListFilter from '@/components/ListFilter';
import { findText } from '@/lib/find';
import { requireTeacher } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { mySubjectIds } from '@/lib/staff';
import { getT } from '@/lib/lang';
import { fmtEGP } from '@/lib/util';
import { priceNow } from '@/components/PriceTag';
import { trackName } from '@/lib/tracks';
import ShareForm from './ShareForm';
import ActForm from '@/components/ActForm';
import ConfirmButton from '@/components/Confirm';
import { cairo, cairoDate } from '@/lib/util';
import { saveTeacherTerms, addSettlement, deleteSettlement, editSale, deleteSale } from '@/app/actions/finance';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Finances' };

const DAY = 86400000;
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

// Finances. The admin sees every teacher and assistant, sets the academy's percentage, and decides per teacher
// who takes the money from students. Every paid opening is written down with its price (access_sales):
// opened by the teacher = he took the money and owes the academy its share; opened by the admin = the academy
// took it and owes the teacher his share. Transfers either way settle the balance.
// A teacher sees only his own account and courses.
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
    scope(ad.from('student_course_payments').select('student_id, subject_id, paid, total, updated_at').limit(50000), 'subject_id'),
    // round 32: hidden students are opened for free, so they never count toward a teacher's money
    ad.from('profiles').select('id').eq('role', 'student').or('is_test.eq.true,blocked.eq.true,removed_at.not.is.null,hidden.eq.true').limit(5000),
    ad.from('revenue_shares').select('staff_id, subject_id, teacher_percent'),
    ad.from('staff_subjects').select('staff_id, subject_id, profiles(role)'),
    ad.from('profiles').select('id, full_name, email, phone, student_code').eq('role', 'teacher').order('full_name'),
  ]);
  const [{ data: terms }, { data: sales }, { data: moves }] = await Promise.all([
    sb.from('teacher_terms').select('staff_id, collects_self, settle_on, pay_to'),
    sb.from('access_sales').select('id, student_id, item_kind, title, teacher_id, price, teacher_percent, collector, created_at, edited_at, subjects(name)').order('created_at', { ascending: false }).limit(3000),
    sb.from('teacher_settlements').select('id, teacher_id, direction, amount, note, created_at').order('created_at', { ascending: false }).limit(1000),
  ]);
  const termOf = Object.fromEntries((terms || []).map((x) => [x.staff_id, x]));
  const stuIds = [...new Set((sales || []).map((x) => x.student_id).filter(Boolean))].slice(0, 1000);
  const { data: stus } = stuIds.length ? await ad.from('profiles').select('id, full_name, student_code').in('id', stuIds) : { data: [] };
  const stuName = Object.fromEntries((stus || []).map((x) => [x.id, [x.student_code, x.full_name].filter(Boolean).join(' · ')]));
  const skip = new Set((hidden || []).map((p) => p.id));
  // round 32: what each student paid so far and still owes per course (the admin: everyone; a teacher: their courses)
  const feeRows = (pays || []).filter((f) => !skip.has(f.student_id) && (Number(f.paid) > 0 || Number(f.total) > 0))
    .sort((x, y) => String(y.updated_at || '').localeCompare(String(x.updated_at || ''))).slice(0, 300);
  const feeIds = [...new Set(feeRows.map((f) => f.student_id))].filter((id) => !stuIds.includes(id));
  const { data: feeStus } = feeIds.length ? await ad.from('profiles').select('id, full_name, student_code').in('id', feeIds) : { data: [] };
  for (const x of feeStus || []) stuName[x.id] = [x.student_code, x.full_name].filter(Boolean).join(' · ');
  const tName = Object.fromEntries((teachers || []).map((x) => [x.id, x.full_name || t('Teacher', 'مدرس')]));
  const tRow = Object.fromEntries((teachers || []).map((x) => [x.id, x]));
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
  // the academy's percentage from a teacher's percentage (the forms ask the academy's)
  const acOf = (tp) => (tp === undefined || tp === null ? undefined : r2(100 - Number(tp)));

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
      // «قبض» (wage) and bonuses add; late, no-reply and manual deductions take off; payouts and advances «سلفة» are paid
      const minus = k('late') + k('noreply') + k('deduction');
      const earned = r2(k('session') + k('bonus') + k('wage') - minus);
      const paid = r2(k('payout') + k('advance'));
      return {
        m, sessions: n('session'), sessionsAmt: k('session'), bonus: r2(k('bonus') + k('wage')), minus: r2(minus), advance: k('advance'), paid, owed: r2(earned - paid),
        replies: (waits || []).filter((w) => w.answered_by === m.id).length, uploads: (ups || []).filter((u) => u.staff_id === m.id).length,
      };
    });
  }
  const owedAll = r2(staffRows.reduce((a, x) => a + Math.max(0, x.owed), 0));
  const signed = (n) => (Number(n) < 0 ? `− ${fmtEGP(r2(-n), lang)}` : fmtEGP(r2(n), lang));
  const roleName = (r) => (r === 'manager' ? t('Admin team', 'التيم الإداري') : t('Scientific team', 'التيم العلمي'));

  const CourseTable = ({ list, academy }) => (
    <div className="tablewrap"><table className="acct">
      <thead><tr>
        <th>{t('Course', 'الكورس')}</th><th>{t('Students', 'الطلاب')}</th><th>{t('Fees recorded', 'الرسوم المسجلة')}</th>
        {!academy && <><th>{t('Teacher %', 'نسبة المدرس')}</th><th>{t('Teacher', 'المدرس')}</th></>}<th>{t('Academy', 'الأكاديمية')}</th>
        {admin && !academy && <th>{t('Academy % for this course', 'نسبة الأكاديمية لهذا الكورس')}</th>}
      </tr></thead>
      <tbody>{list.map((x) => (
        <tr key={`${x.s.id}:${x.tid}`}>
          <td><b>{x.s.name}</b><br /><span className="small mut">{trackName(x.s.universities, t)}{x.split > 1 ? ` · ${t('shared by', 'مشترك بين')} ${x.split}` : ''}</span></td>
          <td>{x.students}</td><td>{money(x.got)}</td>
          {!academy && <><td>{x.pct}%</td><td>{money(x.teacher)}</td></>}<td>{money(x.got - x.teacher)}</td>
          {admin && !academy && <td><ShareForm key={`c-${x.s.id}-${cShare[x.s.id]}`} scope="course" target={x.s.id} value={acOf(cShare[x.s.id])} placeholder={`${acOf(tShare[x.tid] ?? def)}`} /></td>}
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

  // each teacher's account with the academy (sums done in the database)
  const accIds = admin ? [...new Set([...teacherIds, ...(sales || []).map((x) => x.teacher_id), ...(terms || []).map((x) => x.staff_id)])].filter((id) => id && tName[id]) : [user.id];
  const accs = Object.fromEntries(await Promise.all(accIds.map(async (id) => [id, (await sb.rpc('teacher_account', { p_teacher: id })).data?.[0] || {}])));
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const balOf = (id) => r2(accs[id]?.balance);
  const teachersOwe = r2(accIds.reduce((a, id) => a + Math.max(0, -balOf(id)), 0));
  const academyOwes = r2(accIds.reduce((a, id) => a + Math.max(0, balOf(id)), 0));
  const KIND = { course: t('Whole course', 'الكورس كامل'), lesson: t('Lecture', 'محاضرة'), review: t('Review', 'مراجعة') };
  const share = (x) => r2(Number(x.price) * Number(x.teacher_percent) / 100);

  const Account = ({ tid }) => {
    const a = accs[tid] || {};
    const tm = termOf[tid] || {};
    const bal = balOf(tid);
    const due = tm.settle_on && tm.settle_on <= today;
    const when = tm.settle_on ? cairoDate(`${tm.settle_on}T12:00:00Z`, lang) : null;
    const mySales = (sales || []).filter((x) => x.teacher_id === tid);
    const myMoves = (moves || []).filter((x) => x.teacher_id === tid);
    return (
      <div className="finacct">
        <p className="small" style={{ margin: '0 0 8px' }}>
          {tm.collects_self
            ? <span className="tag or">{admin ? t('Collects from students himself', 'يحاسب الطلاب بنفسه') : t('You collect from your students', 'تحاسب طلابك بنفسك')}</span>
            : <span className="tag">{admin ? t('The academy collects', 'الأكاديمية تحاسب الطلاب') : t('The academy collects from your students', 'الأكاديمية تحاسب طلابك')}</span>}
        </p>
        <div className="finsum">
          <div><b>{money(a.sales_total)}</b><span>{t(`Opened for students (${a.sales ?? 0})`, `قيمة ما فُتح للطلاب (${a.sales ?? 0})`)}</span></div>
          <div><b>{money(a.teacher_earned)}</b><span>{admin ? t('Teacher\'s share', 'نصيب المدرس') : t('Your share', 'نصيبك')}</span></div>
          <div><b>{money(Number(a.sales_total || 0) - Number(a.teacher_earned || 0))}</b><span>{t('Academy\'s share', 'نصيب الأكاديمية')}</span></div>
          <div><b>{money(a.teacher_collected)}</b><span>{admin ? t('Collected by the teacher', 'حصّله المدرس') : t('Collected by you', 'حصّلته أنت')}</span></div>
          <div><b>{money(a.academy_collected)}</b><span>{t('Collected by the academy', 'حصّلته الأكاديمية')}</span></div>
        </div>
        <div className={`finbal ${bal < 0 ? 'owe' : bal > 0 ? 'get' : ''} ${due && bal !== 0 ? 'due' : ''}`}>
          {bal < 0 ? (admin
            ? <><b>{t(`The teacher owes the academy ${money(-bal)}`, `على المدرس للأكاديمية ${money(-bal)}`)}</b>{tm.pay_to ? <span className="small"> · {t('to', 'على')} <bdi>{tm.pay_to}</bdi></span> : null}</>
            : <><b>{t(`Transfer ${money(-bal)} to the academy`, `حوّل ${money(-bal)} إلى الأكاديمية`)}</b>{' '}{tm.pay_to ? <>{t('to', 'على')} <b><bdi>{tm.pay_to}</bdi></b></> : <span className="small">{t('(the admin will add the number)', '(سيضيف المدير رقم التحويل)')}</span>}</>)
            : bal > 0 ? <b>{admin ? t(`The academy owes the teacher ${money(bal)}`, `على الأكاديمية للمدرس ${money(bal)}`) : t(`The academy owes you ${money(bal)}`, `مستحق لك من الأكاديمية ${money(bal)}`)}</b>
            : <b>{t('Nothing is owed either way now.', 'لا توجد مستحقات على أي طرف الآن.')}</b>}
          {when && bal !== 0 && <span className="small" style={{ display: 'block' }}>{t('Settlement date:', 'موعد التسوية:')} <b>{when}</b>{due && <span className="tag bad" style={{ marginInlineStart: 6 }}>{t('Due now', 'حان الموعد')}</span>}</span>}
          {(Number(a.paid_to_academy) > 0 || Number(a.paid_to_teacher) > 0) && <span className="small mut" style={{ display: 'block' }}>
            {Number(a.paid_to_academy) > 0 && t(`Transferred to the academy: ${money(a.paid_to_academy)}. `, `تم تحويله للأكاديمية: ${money(a.paid_to_academy)}. `)}
            {Number(a.paid_to_teacher) > 0 && (admin ? t(`Paid to the teacher: ${money(a.paid_to_teacher)}.`, `تم صرفه للمدرس: ${money(a.paid_to_teacher)}.`) : t(`Paid to you: ${money(a.paid_to_teacher)}.`, `تم صرفه لك: ${money(a.paid_to_teacher)}.`))}
          </span>}
        </div>

        {admin && (
          <div className="two" style={{ marginTop: 12 }}>
            <ActForm key={`terms-${tid}-${tm.collects_self}-${tm.settle_on}-${tm.pay_to}`} action={saveTeacherTerms} submit={t('Save', 'حفظ')}>
              <input type="hidden" name="staff_id" value={tid} />
              <label className="chk"><input type="checkbox" name="collects_self" defaultChecked={!!tm.collects_self} /> {t('The teacher collects from students himself', 'المدرس يحاسب الطلاب بنفسه')}</label>
              <p className="small mut" style={{ margin: '2px 0 8px' }}>{t('On: he opens his own courses and lectures for students, and owes the academy its percentage of each opening. Off: only you open his courses after the student pays the academy, and the academy owes him his share.', 'مفعّل: يفتح كورساته ومحاضراته للطلاب بنفسه، ويُسجَّل عليه نصيب الأكاديمية من كل فتح. غير مفعّل: تفتح أنت كورساته بعد أن يدفع الطالب للأكاديمية، ويُسجَّل له نصيبه على الأكاديمية.')}</p>
              <div className="row2">
                <label className="f">{t('Settlement date', 'موعد التسوية')}<input type="date" name="settle_on" defaultValue={tm.settle_on || ''} /></label>
                <label className="f">{t('Where he transfers the academy\'s share', 'رقم أو وسيلة التحويل للأكاديمية')}<input name="pay_to" maxLength={200} defaultValue={tm.pay_to || ''} placeholder={t('e.g. Vodafone Cash 010…', 'مثال: فودافون كاش 010…')} /></label>
              </div>
            </ActForm>
            <ActForm key={`move-${tid}-${myMoves.length}`} action={addSettlement} submit={t('Record the transfer', 'تسجيل التحويل')} btn="btn sm dark"
              confirm={t('Record this transfer?', 'تسجيل هذا التحويل؟')}>
              <input type="hidden" name="teacher_id" value={tid} />
              <b className="small">{t('Record a transfer', 'تسجيل تحويل')}</b>
              <div className="row2">
                <label className="f">{t('Direction', 'الاتجاه')}<select name="direction" defaultValue={bal > 0 ? 'to_teacher' : 'to_academy'}>
                  <option value="to_academy">{t('Teacher → academy', 'من المدرس إلى الأكاديمية')}</option>
                  <option value="to_teacher">{t('Academy → teacher', 'من الأكاديمية إلى المدرس')}</option></select></label>
                <label className="f">{t('Amount (EGP)', 'المبلغ (جنيه)')}<input name="amount" type="number" min="1" step="any" inputMode="decimal" required defaultValue={bal ? Math.abs(bal) : ''} /></label>
              </div>
              <label className="f">{t('Note', 'ملاحظة')} <small>{t('Optional', 'اختياري')}</small><input name="note" maxLength={300} /></label>
            </ActForm>
          </div>
        )}

        <details style={{ marginTop: 10 }}><summary>{t(`Openings record (${mySales.length})`, `سجل الفتح للطلاب (${mySales.length})`)}</summary>
          {!mySales.length ? <p className="small mut">{t('Nothing yet. Each paid course, lecture or review opened for a student is written here with its price.', 'لا يوجد شيء بعد. كل كورس أو محاضرة أو مراجعة مدفوعة تُفتح لطالب تُسجَّل هنا بسعرها.')}</p> : (
            <div className="tablewrap"><table className="acct">
              <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Student', 'الطالب')}</th><th>{t('Item', 'العنصر')}</th><th>{t('Price', 'السعر')}</th><th>{t('Collected by', 'المحصِّل')}</th><th>{admin ? t('Teacher', 'المدرس') : t('You', 'لك')}</th><th>{t('Academy', 'الأكاديمية')}</th>{admin && <th></th>}</tr></thead>
              <tbody>{mySales.slice(0, 150).map((x) => (
                <tr key={x.id}>
                  <td className="small">{cairo(x.created_at, lang)}</td>
                  <td className="small">{stuName[x.student_id] || '—'}</td>
                  <td className="small">{KIND[x.item_kind]}: {x.title}{x.subjects?.name && x.item_kind !== 'course' ? <span className="mut"> · {x.subjects.name}</span> : null}</td>
                  <td>{money(x.price)}{x.edited_at ? <span className="tag" style={{ marginInlineStart: 4 }}>{t('Edited', 'معدّل')}</span> : null}</td>
                  <td><span className={`tag ${x.collector === 'teacher' ? 'or' : ''}`}>{x.collector === 'teacher' ? t('Teacher', 'المدرس') : t('Academy', 'الأكاديمية')}</span></td>
                  <td>{money(share(x))} <span className="small mut">({r2(x.teacher_percent)}%)</span></td>
                  <td>{money(Number(x.price) - share(x))}</td>
                  {admin && <td>
                    <details className="saleedit"><summary className="small">{t('Edit', 'تعديل')}</summary>
                      <ActForm key={`sale-${x.id}-${x.price}-${x.collector}`} action={editSale} className="inline-f">
                        <input type="hidden" name="id" value={x.id} />
                        <label className="f">{t('Price', 'السعر')}<input name="price" type="number" min="0" step="any" defaultValue={Number(x.price)} /></label>
                        <label className="f">{t('Collected by', 'المحصِّل')}<select name="collector" defaultValue={x.collector}><option value="academy">{t('Academy', 'الأكاديمية')}</option><option value="teacher">{t('Teacher', 'المدرس')}</option></select></label>
                      </ActForm>
                      <form action={deleteSale}><input type="hidden" name="id" value={x.id} /><ConfirmButton msg={t('Delete this opening from the record?', 'حذف هذا الفتح من السجل؟')}>{t('Delete', 'حذف')}</ConfirmButton></form>
                    </details>
                  </td>}
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </details>
        <details style={{ marginTop: 6 }}><summary>{t(`Transfers (${myMoves.length})`, `التحويلات (${myMoves.length})`)}</summary>
          {!myMoves.length ? <p className="small mut">{t('No transfers yet.', 'لا توجد تحويلات بعد.')}</p> : (
            <div className="tablewrap"><table className="acct">
              <thead><tr><th>{t('Date', 'التاريخ')}</th><th>{t('Direction', 'الاتجاه')}</th><th>{t('Amount', 'المبلغ')}</th><th>{t('Note', 'ملاحظة')}</th>{admin && <th></th>}</tr></thead>
              <tbody>{myMoves.map((m) => (
                <tr key={m.id}>
                  <td className="small">{cairoDate(m.created_at, lang)}</td>
                  <td>{m.direction === 'to_academy' ? t('Teacher → academy', 'من المدرس إلى الأكاديمية') : admin ? t('Paid to the teacher', 'تم الصرف للمدرس') : <span className="tag ok">{t('Received by you', 'تم القبض')}</span>}</td>
                  <td><b>{money(m.amount)}</b></td><td className="small">{m.note || ''}</td>
                  {admin && <td><form action={deleteSettlement}><input type="hidden" name="id" value={m.id} /><ConfirmButton msg={t('Delete this transfer?', 'حذف هذا التحويل؟')}>{t('Delete', 'حذف')}</ConfirmButton></form></td>}
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </details>
      </div>
    );
  };

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1100 }}>
      <h2>{admin ? t('Finances', 'المعاملات المالية') : t('My earnings', 'أرباحي')}</h2>
      <p className="mut small">
        {admin
          ? t(`Each paid course, lecture or review opened for a student is recorded with its price. If the teacher opened it, he took the money and owes the academy its percentage; if you opened it, the academy took the money and owes the teacher his share. Default: academy ${r2(100 - def)}%, teacher ${def}%.`,
            `كل كورس أو محاضرة أو مراجعة مدفوعة تُفتح لطالب تُسجَّل بسعرها. إذا فتحها المدرس فقد حصّل المبلغ ويُسجَّل عليه نصيب الأكاديمية، وإذا فتحتها أنت فقد حصّلت الأكاديمية المبلغ ويُسجَّل للمدرس نصيبه. الافتراضي: ${r2(100 - def)}% للأكاديمية و${def}% للمدرس.`)
          : t('Your account with the academy, every opening for your students with its price, and the transfers. Lesson prices are set on each lesson page; the academy sets its percentage.',
            'حسابك مع الأكاديمية، وكل فتح لطلابك بسعره، والتحويلات. تحدد سعر كل درس من صفحة الدرس، وتحدد الأكاديمية نسبتها.')}
      </p>

      {admin && (
        <div className="finsum">
          <div><b>{money(teachersOwe)}</b><span>{t('Teachers owe the academy', 'على المدرسين للأكاديمية')}</span></div>
          <div><b>{money(academyOwes)}</b><span>{t('The academy owes teachers', 'على الأكاديمية للمدرسين')}</span></div>
          <div><b>{money(owedAll)}</b><span>{t('Owed to the team', 'مستحق للتيم')}</span></div>
          <div><b>{money(sum(allRows, 'got'))}</b><span>{t('Fees recorded on students', 'الرسوم المسجلة على الطلاب')}</span></div>
        </div>
      )}
      {admin && (
        <nav className="finjump">
          <a href="#fin-teachers">{t('Teachers', 'المدرسون')}</a>
          {!!byTeacher.academy?.length && <a href="#fin-own">{t('Your courses', 'كورساتك')}</a>}
          <a href="#fin-fees">{t('Student payments', 'مدفوعات الطلاب')}</a>
          <a href="#fin-team">{t('Team', 'التيم')}</a>
          <a href="#fin-pct">{t('Academy percentage', 'نسبة الأكاديمية')}</a>
        </nav>
      )}

      {!admin && (
        <div className="panel finteacher">
          <div className="hd"><b>{t('Your account with the academy', 'حسابك مع الأكاديمية')}</b><span className="small mut">{t(`Your share: ${pctOf({ id: null }, user.id)}%`, `نسبتك: ${pctOf({ id: null }, user.id)}%`)}</span></div>
          <Account tid={user.id} />
        </div>
      )}

      <h3 id="fin-teachers" style={{ marginTop: 22 }}>{admin ? t('Teachers', 'المدرسون') : t('My courses', 'كورساتي')}</h3>
      {admin && !!accIds.length && <p className="small mut" style={{ marginTop: 0 }}>{t('Tap a teacher to open their account, settings, transfers and courses.', 'اضغط على المدرس لفتح حسابه وإعداداته والتحويلات والكورسات.')}</p>}
      {!(admin ? accIds : teacherIds).length && <p className="mut">{admin ? t('No teachers with courses yet.', 'لا يوجد مدرسون لديهم كورسات بعد.') : t('No courses of yours yet.', 'لا توجد كورسات لك بعد.')}</p>}
      {admin && accIds.length > 3 && <ListFilter placeholder={t('Find a teacher by code, email, mobile or name', 'ابحث عن مدرس بالكود أو البريد أو الرقم أو الاسم')} empty={t('No one matches.', 'لا يوجد أحد بهذا البحث.')} />}
      {admin && accIds.map((tid) => {
        const list = byTeacher[tid] || [];
        const tp = tRow[tid] || {};
        const bal = balOf(tid);
        const tm = termOf[tid] || {};
        const due = tm.settle_on && tm.settle_on <= today && bal !== 0;
        return (
          <details className="finrow" key={tid} data-find={findText(tp.full_name, tp.email, tp.student_code, tp.phone)}>
            <summary>
              <span className="fr-name"><b>{tName[tid] || t('Teacher', 'مدرس')}</b><span className="small mut">{list.reduce((a, x) => a + x.students, 0)} {t('students', 'طالب')} · {t('academy', 'الأكاديمية')} {acOf(tShare[tid] ?? def)}%{tm.collects_self ? ` · ${t('collects himself', 'يحاسب بنفسه')}` : ''}</span></span>
              <span className={`fr-bal ${bal < 0 ? 'owe' : bal > 0 ? 'get' : ''}`}>{bal < 0 ? t(`Owes ${money(-bal)}`, `عليه ${money(-bal)}`) : bal > 0 ? t(`Due ${money(bal)}`, `له ${money(bal)}`) : t('Settled', 'لا مستحقات')}{due && <span className="tag bad">{t('Due now', 'حان الموعد')}</span>}</span>
            </summary>
            <div className="fr-body">
              <p className="small" style={{ margin: '0 0 8px' }}>{t('Academy percentage for this teacher', 'نسبة الأكاديمية لهذا المدرس')} <ShareForm key={`t-${tid}-${tShare[tid]}`} scope="teacher" target={tid} value={acOf(tShare[tid])} placeholder={`${acOf(def)}`} /></p>
              <Account tid={tid} />
              {!!list.length && <details style={{ marginTop: 10 }}><summary>{t('Courses and lesson values', 'الكورسات وقيمة الدروس')}</summary>
                <CourseTable list={list} />
                {list.map((x) => (
                  <details key={x.s.id}><summary>{t('Lessons', 'الدروس')}: {x.s.name}</summary><LessonTable x={x} /></details>
                ))}
              </details>}
            </div>
          </details>
        );
      })}
      {!admin && teacherIds.map((tid) => {
        const list = byTeacher[tid] || [];
        return (
          <div className="panel finteacher" key={tid}>
            {!!list.length && <details style={{ marginTop: 10 }} open><summary>{t('Courses and lesson values', 'الكورسات وقيمة الدروس')}</summary>
              <CourseTable list={list} />
              {list.map((x) => (
                <details key={x.s.id}><summary>{t('Lessons', 'الدروس')}: {x.s.name}</summary><LessonTable x={x} /></details>
              ))}
            </details>}
          </div>
        );
      })}

      {admin && !!byTeacher.academy?.length && (
        <>
          <h3 id="fin-own" style={{ marginTop: 22 }}>{t('Courses you teach (all to the academy)', 'كورسات تدرّسها بنفسك (بالكامل للأكاديمية)')}</h3>
          <div className="panel"><CourseTable list={byTeacher.academy} academy /></div>
        </>
      )}

      {admin && (
        <>
          <h3 id="fin-team" style={{ marginTop: 22 }}>{t('Team', 'التيم')}</h3>
          <p className="small mut" style={{ marginTop: 0 }}>{t('Pay «قبض», bonuses, deductions and advances «سلفة» are added on Team pay. Tap a name to open it.', 'القبض والمكافآت والخصومات والسلف تُسجَّل من صفحة «مستحقات الفريق». اضغط على الاسم لفتحها.')}</p>
          {!staffRows.length ? <p className="mut">{t('No team members yet.', 'لا يوجد أعضاء في التيم بعد.')}</p> : (
            <div className="tablewrap"><table className="acct fintable">
              <thead><tr>
                <th>{t('Name', 'الاسم')}</th><th>{t('Sessions', 'الجلسات')}</th><th>{t('Replies (30 days)', 'الردود (30 يومًا)')}</th>
                <th>{t('Pay and bonuses', 'القبض والمكافآت')}</th><th>{t('Deductions', 'الخصومات')}</th><th>{t('Advances', 'السلف')}</th><th>{t('Paid', 'المدفوع')}</th><th>{t('Balance', 'الرصيد')}</th>
              </tr></thead>
              <tbody>{staffRows.map((x) => (
                <tr key={x.m.id}>
                  <td><Link href={`/staff/pay?who=${x.m.id}`}><b>{x.m.full_name || t('Member', 'عضو')}</b></Link><br /><span className="small mut">{roleName(x.m.role)}</span></td>
                  <td>{x.m.role === 'manager' ? '—' : <>{x.sessions} · {money(x.sessionsAmt)}</>}</td><td>{x.m.role === 'manager' ? '—' : x.replies}</td>
                  <td>{money(x.bonus)}</td><td>{money(x.minus)}</td><td>{money(x.advance)}</td><td>{money(x.paid)}</td>
                  <td><b className={x.owed < 0 ? 'neg' : ''} dir="ltr">{signed(x.owed)}</b></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </>
      )}

      <h3 id="fin-fees" style={{ marginTop: 22 }}>{t('Student payments', 'مدفوعات الطلاب')}</h3>
      <p className="small mut" style={{ marginTop: 0 }}>{t('Filled in when the academy presses «Payment received» on a request (or the admin sets the fees on the student’s page).', 'تتحدث لما الأكاديمية تدوس «تم الاستلام» على الطلب (أو يحدد المدير الرسوم من صفحة الطالب).')}</p>
      {!feeRows.length ? <p className="mut small">{t('No payments recorded yet.', 'لا توجد مدفوعات مسجلة بعد.')}</p> : (
        <div className="tablewrap"><table className="acct">
          <thead><tr><th>{t('Student', 'الطالب')}</th><th>{t('Course', 'الكورس')}</th><th>{t('Paid', 'المدفوع')}</th><th>{t('Price', 'السعر')}</th><th>{t('Still owed', 'المتبقي')}</th></tr></thead>
          <tbody>{feeRows.map((f) => {
            const left = Math.max(0, Number(f.total) - Number(f.paid));
            return (
              <tr key={`${f.student_id}-${f.subject_id}`}>
                <td className="small"><Link href={`/staff/students/${f.student_id}`}>{stuName[f.student_id] || '—'}</Link></td>
                <td className="small">{(subjects || []).find((x) => x.id === f.subject_id)?.name || '—'}</td>
                <td><b>{money(f.paid)}</b></td><td>{Number(f.total) > 0 ? money(f.total) : '—'}</td>
                <td>{left > 0 ? <span className="tag or">{money(left)}</span> : <span className="tag ok">{t('Paid in full', 'تم السداد')}</span>}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      )}

      {admin && (
        <div className="panel" id="fin-pct" style={{ marginTop: 22 }}>
          <b>{t('Academy percentage (default for every teacher)', 'نسبة الأكاديمية (الافتراضية لكل مدرس)')}</b>{' '}
          <ShareForm key={`d-${def}`} scope="default" value={acOf(def)} />
          <p className="small mut" style={{ margin: '6px 0 0' }}>{t('The teacher gets the rest. A teacher\'s own percentage replaces the default, and a course\'s replaces the teacher\'s. Leave a box empty to use the wider one. A new percentage counts for openings after the change.', 'يحصل المدرس على الباقي. نسبة المدرس تحل محل الافتراضية، ونسبة الكورس تحل محل نسبة المدرس. اترك الخانة فارغة لاستخدام النسبة الأعم. النسبة الجديدة تُحسب على ما يُفتح بعد التغيير.')}</p>
        </div>
      )}
    </div></div>
  );
}
