import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireStudent } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { accessState } from '@/lib/access';
import { startPayment } from '@/app/actions/student';
import { paymobEnabled } from '@/lib/paymob';
import { paymentsEnabled } from '@/lib/site';
import ManualPay from '@/components/ManualPay';
import { Wm, Seal } from '@/components/Marks';
import PriceTag, { FeeStatus, afterPromo, promoFor, PriceReceipt, priceNow } from '@/components/PriceTag';
import InstaPayBox from '@/components/InstaPayBox';
import { fmtEGP, fmtDur, initials, termPrice, kindName, cairoDate, cairo } from '@/lib/util';
import { getT } from '@/lib/lang';
import { staffName } from '@/lib/roles';
import { firstWhatsApp, waLink, openCourseText, firstInstaPay, instaIsLink } from '@/lib/support';
import { ITEM_KIND, ITEM_ICON, itemHref } from '@/lib/contentKinds';
import RequestButton from '@/components/RequestButton';
import { requestCourseChat } from '@/app/actions/access';

export const dynamic = 'force-dynamic';

const TABS = [['L', 'Lessons', 'الشروحات'], ['Q', 'Quiz revisions', 'مراجعات الكويز'], ['M', 'Midterm revision', 'مراجعة الميدترم'], ['F', 'Final revision', 'المراجعة النهائية'], ['B', 'Books & question banks', 'الكتب وبنوك الأسئلة']];

export default async function SubjectPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp?.tab) ? sp.tab : 'L';
  const { sb, user, profile } = await requireStudent();
  const { lang, t } = await getT();
  const Lock = () => <span className="tag lockred">🔒 {t('Locked', 'مغلق')}</span>;
  const paid = paymentsEnabled();
  const { data: s } = await sb.from('subjects').select('*').eq('id', id).single();
  if (!s) notFound();
  const ad = supabaseAdmin();
  const [{ data: teacher }, acc] = await Promise.all([subjectTeacher(ad, s), accessState(user.id, id)]);
  // round 29: a course that is not open shows nothing of its content (no lectures, counts, reviews or books).
  // Nothing of it is read here, so nothing of it reaches the page.
  const closed = !acc.subjectOpen;
  const none = Promise.resolve({ data: [] });
  const [{ data: lessons }, { data: reviews }, { data: mats }] = closed ? [{ data: [] }, { data: [] }, { data: [] }] : await Promise.all([
    sb.from('lessons').select('id, position, title, description, duration_min, bunny_video_id, solution_video_id, pdf_path, solution_path, free_preview, price, discount_on, discount_price, ask_submit').eq('subject_id', id).order('position'),
    sb.from('reviews').select('id, kind, title, bunny_video_id, pdf_path, free, price, discount_on, discount_price, position').eq('subject_id', id).order('position').order('created_at'),
    sb.from('materials').select('id, kind, title, file_path').eq('subject_id', id).order('created_at'),
  ]);
  const student = profile?.role === 'student';
  const [whats, { data: myReqs }, { data: myPromos }, { data: qw }, insta] = await Promise.all([
    !paid && !student ? firstWhatsApp(sb) : null,
    student ? sb.from('access_requests').select('lesson_id, review_id').eq('student_id', user.id).eq('subject_id', id).in('status', ['new', 'contacted']).limit(500) : { data: [] },
    student ? sb.rpc('my_promos') : { data: [] },
    student && acc.subjectOpen ? sb.rpc('quest_worlds') : { data: [] },
    // round 31: the academy's InstaPay link, shown with this course's price on a locked course
    !paid && student && closed && Number(s.month_price) > 0 ? firstInstaPay(sb).catch(() => null) : null,
  ]);
  // this course's own BoUdy Quest world (its own questions), when it has questions and the course is open
  const game = Array.isArray(qw) ? qw.find((w) => w.world === id) : null;
  // a promo code the student activated for this course (or for any course): the price after it
  const promo = promoFor(myPromos, id);
  const promoPrice = afterPromo(s, promo);
  const showPromo = promoPrice !== null && !acc.subjectOpen;
  const asked = new Set((myReqs || []).map((r) => `${r.lesson_id || ''}:${r.review_id || ''}`));
  // reviews open one by one: the database decides for each (bought, free, or the whole course open)
  const revOpen = Object.fromEntries(await Promise.all((reviews || []).map(async (r) => {
    const { data } = await sb.rpc('can_view_review', { p_student: user.id, p_review: r.id });
    return [r.id, data === true];
  })));
  // extra videos and files under lectures, reviews and books (titles only; links stay on the server)
  const ofCol = (col, rows) => (rows?.length ? sb.from('content_items').select('id, kind, title, position, lesson_id, review_id, material_id').in(col, rows.map((x) => x.id)).order('position').order('created_at') : Promise.resolve({ data: [] }));
  const itemRows = await Promise.all([ofCol('lesson_id', lessons), ofCol('review_id', reviews), ofCol('material_id', mats)]);
  const itemsOf = itemRows.flatMap((x) => x.data || []).reduce((m, it) => { const k = it.lesson_id || it.review_id || it.material_id; (m[k] ||= []).push(it); return m; }, {});
  const Items = ({ of }) => (itemsOf[of] || []).map((it) => <Link key={it.id} href={itemHref(it)}>{ITEM_ICON[it.kind]} {it.title || t(...ITEM_KIND[it.kind])}</Link>);
  const priceOf = (x) => ({ month_price: x.price, discount_on: x.discount_on, discount_price: x.discount_price });
  // a locked lecture, review or book: a student taps "Request access" (the academy and the teacher get it);
  // anyone else sees the support contact
  const AskOpen = ({ name, kind, lesson = null, review = null }) => (
    student ? <RequestButton subjectId={s.id} lessonId={lesson} reviewId={review} done={asked.has(`${lesson || ''}:${review || ''}`)} />
    : whats
      ? <a className="btn sm walock" href={waLink(whats, openCourseText(lang, name, profile?.student_code, kind))} target="_blank" rel="noopener noreferrer">{t('Ask to open on WhatsApp', 'اطلب الفتح على واتساب')}</a>
      : <Link className="btn sm ghost" style={{ color: 'var(--ink)', borderWidth: 1 }} href="/support">{t('Contact us to open it', 'تواصل معنا لفتحه')}</Link>
  );
  // which lessons / reviews have a video (read on the server; the links themselves never reach this page)
  const [{ data: lv }, { data: rv }, { data: ml }, { data: paySet }, { data: myPays }, { data: fee }] = await Promise.all([
    closed ? none : ad.from('lesson_videos').select('lesson_id, video_url, solution_url, pdf_url, solution_pdf_url').in('lesson_id', (lessons || []).map((l) => l.id)),
    closed ? none : ad.from('review_videos').select('review_id, video_url, pdf_url').in('review_id', (reviews || []).map((r) => r.id)),
    closed ? none : ad.from('material_links').select('material_id, file_url').in('material_id', (mats || []).map((m) => m.id)),
    paid ? ad.from('pay_settings').select('vodafone_cash, instapay, note').eq('teacher_id', s.teacher_id).maybeSingle() : { data: null },
    paid ? ad.from('payments').select('id, status, plan, amount, review_note, created_at').eq('student_id', user.id).eq('subject_id', id)
      .eq('method', 'manual').order('created_at', { ascending: false }).limit(1) : { data: null },
    sb.from('student_course_payments').select('total, paid').eq('student_id', user.id).eq('subject_id', id).maybeSingle(),
  ]);
  const mOf = Object.fromEntries((ml || []).map((x) => [x.material_id, x]));
  const lastPay = myPays?.[0];
  const online = paymobEnabled();
  const vOf = Object.fromEntries((lv || []).map((x) => [x.lesson_id, x]));
  const rOf = Object.fromEntries((rv || []).map((x) => [x.review_id, x]));
  const tp = termPrice(s);
  const full = Number(s.month_price) * s.term_months;
  const extrasOpen = acc.subjectOpen;
  const showTabs = !closed && acc.subjOv !== 'locked';
  const revOf = (k) => (reviews || []).filter((r) => r.kind === k);
  // school tracks: each lecture's exam comes before the next lecture; work can be handed in on every lecture
  const lessonIds = (lessons || []).map((l) => l.id);
  const [{ data: uniRow }, { data: lexams }] = await Promise.all([
    ad.from('universities').select('kind').eq('id', s.university_id).maybeSingle(),
    lessonIds.length ? ad.from('exams').select('id, title, lesson_id, closes_at').eq('published', true).in('lesson_id', lessonIds) : { data: [] },
  ]);
  const school = ['school', 'prep'].includes(uniRow?.kind);
  const { data: myAtt } = lexams?.length ? await ad.from('exam_attempts').select('exam_id, status').eq('student_id', user.id).in('exam_id', lexams.map((e) => e.id)) : { data: [] };
  const doneEx = new Set((myAtt || []).filter((a) => a.status !== 'in_progress').map((a) => a.exam_id));
  const examsOf = (lexams || []).reduce((m, e) => { (m[e.lesson_id] ||= []).push(e); return m; }, {});
  const pos = Object.fromEntries((lessons || []).map((l) => [l.id, l.position]));
  // the earlier lecture whose exam is still to be taken (school only; a closed exam does not block)
  const blockOf = (l) => {
    if (!school || acc.staff) return null;
    const waiting = (lexams || []).filter((e) => pos[e.lesson_id] < l.position && !doneEx.has(e.id) && !(e.closes_at && new Date(e.closes_at) < new Date()));
    return waiting.sort((a, b) => pos[b.lesson_id] - pos[a.lesson_id])[0] || null;
  };
  const openCount = (lessons || []).filter((l) => acc.lessonOpen(l)).length;
  // which lessons have a real-life application (titles stay on the lesson's own page)
  const { data: realRows } = lessonIds.length ? await ad.from('real_apps').select('lesson_ids').eq('subject_id', id).eq('live', true).limit(300) : { data: [] };
  const realAll = (realRows || []).some((r) => !(r.lesson_ids || []).length);
  const realSet = new Set((realRows || []).flatMap((r) => r.lesson_ids || []));

  return (
    <>
      <div className="band subHead wz">
        <Wm kind="tile" style={{ color: '#fff', opacity: 0.05 }} />
        <Seal style={{ color: '#fc7300', opacity: 0.25, width: 150, height: 150, top: -30, left: '4%', transform: 'rotate(-12deg)' }} />
        <div className="wrap">
          <Link className="back" href="/subjects">{t('‹ All courses', '‹ كل الكورسات')}</Link>
          <div className="row">
            <div className="ic" style={{ background: s.color }}>{initials(s)}</div>
            <div>
              <h2 style={{ margin: 0 }}>{s.name}</h2>
              {s.name_en && <div className="en">{s.name_en}</div>}
              {teacher?.full_name && <div className="small" style={{ color: '#c9dde4' }}>{t('Taught by', 'تدريس')} {staffName(teacher, lang)}</div>}
              {!paid && Number(s.month_price) > 0 && !showPromo && <div className="small" style={{ color: '#ffd9b8', marginTop: 4 }}>{t('Course fee:', 'رسوم الكورس:')} <PriceTag s={s} lang={lang} /></div>}
              {showPromo && (
                <div style={{ marginTop: 8 }}>
                  <PriceReceipt s={s} p={promo} lang={lang} />
                  <div className="small" style={{ color: '#ffd9b8', marginTop: 6 }}>{promo.expires_at ? <>⏳ {t('Offer ends', 'العرض ينتهي')} <b style={{ color: '#ffd166' }}>{cairo(promo.expires_at, lang)}</b> · </> : null}{t('Send the screenshot to the academy to get this price.', 'أرسل صورة الشاشة إلى الأكاديمية لتحصل على هذا السعر.')}</div>
                </div>
              )}
              {fee && <div style={{ marginTop: 6 }}><FeeStatus row={fee} lang={lang} /></div>}
            </div>
            <span style={{ marginInlineStart: 'auto' }}>
              {paid && acc.sub ? <span className="tag ok">{t('Subscribed until', 'مشترك حتى')} {cairoDate(acc.sub.ends_at, lang)}</span>
                : !acc.subjectOpen ? <span className="tag or">{paid ? t('Not subscribed', 'غير مشترك') : t('Locked', 'مغلق')}</span>
                : acc.allLessons || openCount === (lessons?.length || 0) ? <span className="tag ok">{t('Full access', 'متاح بالكامل')}</span>
                : <span className="tag ok">{t(`${openCount} of ${lessons.length} lessons open`, `${openCount} من ${lessons.length} درس متاح`)}</span>}
            </span>
          </div>
        </div>
      </div>
      <div className="band">
        <div className="wrap">
          {student && closed && sp?.req && <p className="panel err" role="alert">{sp.req === 'many' ? t('Too many requests today. Please try again tomorrow.', 'طلبات كثيرة اليوم. حاول مرة أخرى غدًا.') : t('The request could not be sent. Please try again.', 'تعذر إرسال الطلب. حاول مرة أخرى.')}</p>}
          {sp?.pay === 'error' && <p className="err">The payment page could not be opened. Please try again later.</p>}
          {!paid && !acc.subjectOpen && (
            <div className="panel">
              <b>🔒 {t('This course is not open to you yet', 'هذا الكورس غير متاح لك بعد')}</b><br />
              <span className="small">{t('Access is granted to your account email:', 'يتم فتح الكورس على البريد الإلكتروني لحسابك:')} <b dir="ltr">{profile?.email}</b></span>
              <p style={{ margin: '10px 0 0' }}>
                {student ? (
                  insta && instaIsLink(insta.target) && !asked.has(':') ? (
                    // round 32: pay straight away by InstaPay; the request still reaches the academy, which opens the
                    // course after it sees the money arrive (the site cannot check an InstaPay transfer itself)
                    <form action={requestCourseChat} className="reqchat">
                      <input type="hidden" name="subject_id" value={s.id} />
                      <input type="hidden" name="pay" value="1" />
                      <button className="btn req" type="submit">⚡ {t('Pay by InstaPay and request the course', 'ادفع بإنستاباي واطلب الكورس')}</button>
                      <span className="small mut" style={{ display: 'block', marginTop: 6 }}>{t('Copy the amount below first. InstaPay opens; after the academy sees your transfer, the course opens on your account and the amount shows in your profile.', 'انسخ المبلغ اللي تحت الأول. هيتفتح إنستاباي، وبعد ما الأكاديمية تتأكد من التحويل يتفتح الكورس على حسابك ويظهر المبلغ في ملفك.')}</span>
                    </form>
                  ) : (
                  <form action={requestCourseChat} className="reqchat">
                    <input type="hidden" name="subject_id" value={s.id} />
                    <button className="btn req" type="submit">💬 {asked.has(':') ? t('Follow your request in Messages', 'تابع طلبك في رسائل الدعم') : t('Request to open this course', 'اطلب فتح الكورس')}</button>
                    <span className="small mut" style={{ display: 'block', marginTop: 6 }}>{asked.has(':') && insta ? t('Paid already? The academy opens the course once it sees your transfer. You can send a message here.', 'دفعت؟ الأكاديمية هتفتح الكورس أول ما تتأكد من التحويل، وتقدر تبعت رسالة من هنا.') : t('This opens a support chat with the academy about this course.', 'هتتحول لرسائل الدعم مع الأكاديمية بخصوص الكورس ده.')}</span>
                  </form>
                  )
                )
                  : whats
                  ? <a className="btn sm walock" href={waLink(whats, openCourseText(lang, s.name, profile?.student_code))} target="_blank" rel="noopener noreferrer">{t('Ask support on WhatsApp to open it', 'اطلب فتحه من الدعم على واتساب')}</a>
                  : <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/support">{t('Contact us to open it', 'تواصل معنا لفتحه')}</Link>}
              </p>
              {insta && <InstaPayBox target={insta.target} amount={showPromo ? promoPrice : priceNow(s)} />}
            </div>
          )}
          {acc.subjectOpen && profile?.role === 'student' && (
            <p><Link className="btn sm dark" href={`/ask?s=${s.id}`}>{t('Ask a question', 'اسأل سؤالًا')}</Link></p>
          )}
          {game && (
            <Link className="panel qcourse" href={`/quest?w=${s.id}`}>
              <span className="qpromo-ic" aria-hidden="true">🎮</span>
              <span><b>{t('BoUdy Quest for this course', 'تحدّي BoUdy لهذا الكورس')}</b><br />
                <span className="small">{t(`Play and answer this course's questions. Your best score: ${Number(game.best_score) || 0}.`, `العب وأجب عن أسئلة هذا الكورس. أعلى نتيجة لك: ${Number(game.best_score) || 0}.`)}</span></span>
              <span className="btn sm">{t('Play', 'العب')}</span>
            </Link>
          )}
          {!paid && acc.subjectOpen && !acc.allLessons && openCount === 0 && !!lessons?.length && (
            <div className="panel">
              <b>🔓 {t('Course access granted', 'تم فتح الكورس لك')}</b><br />
              <span className="small">{t('Lessons will open as they are released to you.', 'ستُفتح الشروحات تباعًا عند إتاحتها لك.')}</span>
            </div>
          )}
          {paid && !acc.subjectOpen && acc.subjOv !== 'locked' && Number(s.month_price) > 0 && !online && (
            lastPay?.status === 'pending' ? (
              <div className="panel waitbox"><b>⏳ Subscription request received</b><br /><span className="small mut">{lastPay.plan === 'term' ? 'Term' : 'Monthly'} subscription, {fmtEGP(lastPay.amount)}. The course opens once the transfer is confirmed.</span></div>
            ) : !paySet || (!paySet.vodafone_cash && !paySet.instapay) ? (
              <p className="panel mut">Online subscription is not available for this course.</p>
            ) : (
              <>
                {lastPay?.status === 'rejected' && <p className="panel err">Your previous transfer was not confirmed{lastPay.review_note ? `: ${lastPay.review_note}` : '.'} Please resend with the correct number and a receipt.</p>}
                <ManualPay subjectId={s.id} userId={user.id} settings={paySet}
                  monthPrice={fmtEGP(s.month_price)} termPrice={fmtEGP(tp)} termLabel={`Term subscription (${s.term_months} months)`}
                  oldTerm={s.term_discount > 0 ? `Instead of ${fmtEGP(full)} · ${s.term_discount}% off` : null} />
              </>
            )
          )}
          {paid && !acc.subjectOpen && acc.subjOv !== 'locked' && Number(s.month_price) > 0 && online && (
            <form action={startPayment} className="subBox">
              <input type="hidden" name="subject_id" value={s.id} />
              <label className="opt">
                <input type="radio" name="plan" value="month" defaultChecked /> <b>Monthly</b>
                <div className="p">{fmtEGP(s.month_price)}</div>
                <div className="small mut">All lessons, solutions and revisions for one month</div>
              </label>
              <label className="opt">
                <input type="radio" name="plan" value="term" /> <b>Term ({s.term_months} months)</b>
                <div className="p">{fmtEGP(tp)}</div>
                {s.term_discount > 0 && <div className="small"><span className="old">{fmtEGP(full)}</span> · {s.term_discount}% off</div>}
              </label>
              <div className="act">
                <span className="small mut">Card, wallet or Fawry. Access starts once payment is complete.</span>
                <button className="btn" type="submit">Subscribe and pay</button>
              </div>
            </form>
          )}
          {acc.subjOv === 'locked' && <p className="panel err">{t('This course has been locked on your account.', 'تم إغلاق هذا الكورس على حسابك.')}</p>}

          {showTabs && (<>
          <div className="tabs" role="tablist">
            {TABS.map(([k, en, ar]) => <Link key={k} href={`?tab=${k}`} role="tab" aria-selected={tab === k} className={tab === k ? 'btn sm' : 'btn sm ghost'} style={tab === k ? undefined : { color: 'var(--ink)', borderWidth: 1 }}>{t(en, ar)}</Link>)}
          </div>

          {tab === 'L' && (
            <div>
              {!lessons?.length && <p className="mut">{t('No lessons yet.', 'لا توجد شروحات بعد.')}</p>}
              {(lessons || []).map((l, i) => {
                const block = acc.lessonOpen(l) ? blockOf(l) : null;
                const open = acc.lessonOpen(l) && !block;
                return (
                  <div className="lesson" key={l.id}>
                    <div className="n">{i + 1}</div>
                    <div>
                      <div className="t">{l.title}{' '}
                        {!acc.allLessons && open && l.free_preview ? <span className="tag freetag">{t('Free', 'مجاني')}</span>
                          : !open && Number(l.price) > 0 ? <PriceTag lang={lang} s={priceOf(l)} /> : null}</div>
                      <div className="d">{fmtDur(l.duration_min, lang)}{l.description ? ` · ${l.description}` : ''}</div>
                    </div>
                    <div className="res">
                      {block ? <><span className="tag lockred">🔒 {t('Take the previous lesson\'s exam first', 'امتحن الحصة السابقة أولًا')}</span><Link href={`/exams/${block.id}`}>📝 {block.title}</Link></>
                        : !open ? <><Lock />{!paid && (acc.subjectOpen || Number(l.price) > 0) && <AskOpen name={`${s.name}: ${l.title}`} kind="lesson" lesson={l.id} />}</> : (
                        <>
                          {(vOf[l.id]?.video_url || l.bunny_video_id) && <Link href={`/watch/lesson/${l.id}`}>▶ {t('Lesson', 'الشرح')}</Link>}
                          {(l.pdf_path || vOf[l.id]?.pdf_url) && <a href={`/read/lesson-pdf/${l.id}`}>{t('Lesson PDF', 'ملف الشرح PDF')}</a>}
                          {(l.solution_path || vOf[l.id]?.solution_pdf_url) && <a href={`/read/lesson-sol/${l.id}`}>{t('Solution', 'الحل')}</a>}
                          {(vOf[l.id]?.solution_url || l.solution_video_id) && <Link href={`/watch/solution/${l.id}`}>▶ {t('Solution video', 'فيديو الحل')}</Link>}
                          <Items of={l.id} />
                          {(examsOf[l.id] || []).map((e) => <Link key={e.id} href={`/exams/${e.id}`}>📝 {e.title}{doneEx.has(e.id) ? ' ✓' : ''}</Link>)}
                          {(school || l.ask_submit) && <Link href={`/lesson/${l.id}/submit`}>📤 {t('Hand in', 'التسليم')}</Link>}
                          {(realAll || realSet.has(l.id)) && <Link href={`/lesson/${l.id}/real`}>🌍 {t('Real-life application', 'التطبيق العملي')}</Link>}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {['Q', 'M', 'F'].includes(tab) && (() => {
            const list = revOf({ Q: 'quiz', M: 'mid', F: 'final' }[tab]);
            return (
              <div className="revs">
                {!list.length && <p className="mut">{t('No revisions yet.', 'لا توجد مراجعات بعد.')}</p>}
                {!!list.length && <p className="tagline">{t('Reviews that cover the exam, nothing outside it', 'مراجعات مبيخرجش عنها الامتحان')}</p>}
                {list.map((r) => {
                  const open = revOpen[r.id];
                  return (
                    <div className="rev" key={r.id}>
                      <div className="k">{kindName(r.kind, lang)}{' '}
                        {open && r.free ? <span className="tag freetag">{t('Free', 'مجاني')}</span>
                          : !open ? <span className="tag lockred">🔒 {t('Locked', 'مغلقة')}</span> : null}</div>
                      <h3>{r.title}</h3>
                      {!open && !r.free && Number(r.price) > 0 && <div style={{ margin: '4px 0' }}><PriceTag lang={lang} s={priceOf(r)} /></div>}
                      <div className="res">
                        {!open ? (!paid && <AskOpen name={`${s.name}: ${r.title}`} kind="review" review={r.id} />) : (
                          <>
                            {(rOf[r.id]?.video_url || r.bunny_video_id) && <Link href={`/watch/review/${r.id}`}>▶ {t('Video', 'فيديو')}</Link>}
                            {(r.pdf_path || rOf[r.id]?.pdf_url) && <a href={`/read/review/${r.id}`}>PDF</a>}
                            <Items of={r.id} />
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {tab === 'B' && (
            <div className="revs">
              {!mats?.length && <p className="mut">{t('No books or question banks yet.', 'لا توجد كتب أو بنوك أسئلة بعد.')}</p>}
              {(mats || []).map((m) => (
                <div className="rev" key={m.id}>
                  <div className="k">{kindName(m.kind, lang)}</div>
                  <h3>{m.title}</h3>
                  <div className="res">{!extrasOpen ? <><Lock />{!paid && <AskOpen name={`${s.name}: ${m.title}`} kind="material" />}</> : (<>
                    {(m.file_path || mOf[m.id]?.file_url) && <a href={`/read/material/${m.id}`}>{t('Open file', 'فتح الملف')}</a>}
                    <Items of={m.id} />
                  </>)}</div>
                </div>
              ))}
            </div>
          )}
          </>)}
        </div>
      </div>
    </>
  );
}

// the teacher's name shown to students: a teacher the admin assigned to the subject, else the subject's main teacher
async function subjectTeacher(ad, s) {
  const { data: links } = await ad.from('staff_subjects').select('staff_id').eq('subject_id', s.id);
  const ids = [...new Set([...(links || []).map((l) => l.staff_id), s.teacher_id])];
  const { data: people } = await ad.from('profiles').select('id, full_name, role, staff_track, blocked').in('id', ids);
  const pick = (people || []).find((p) => p.role === 'teacher' && !p.blocked) || (people || []).find((p) => p.id === s.teacher_id);
  // the title follows this course's track: "Eng." on a university course, "Mr." on a school or prep course
  const { data: u } = s.university_id ? await ad.from('universities').select('kind').eq('id', s.university_id).maybeSingle() : { data: null };
  return { data: pick ? { full_name: pick.full_name, role: pick.role, staff_track: u?.kind === 'uni' ? 'uni' : u?.kind ? 'school' : pick.staff_track } : null };
}
