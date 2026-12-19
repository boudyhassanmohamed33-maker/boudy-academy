import Link from 'next/link';
import RequestGuide from '@/components/RequestGuide';
import ListFilter from '@/components/ListFilter';
import Avatar from '@/components/Avatar';
import ConfirmButton from '@/components/Confirm';
import { findText } from '@/lib/find';
import { requireViewer } from '@/lib/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getT } from '@/lib/lang';
import { cairo, fmtEGP } from '@/lib/util';
import { waLink } from '@/lib/support';
import { trackName } from '@/lib/tracks';
import { priceNow } from '@/components/PriceTag';
import { REQ_STATUS, reqItem, reqWaText } from '@/lib/accessReq';
import { quickRequest, bulkApprove, confirmPayment } from '@/app/actions/access';
import { mgrOn } from '@/lib/mgr';
import { firstInstaPay, instaIsLink } from '@/lib/support';
import { teacherCollects } from '@/lib/staff';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Access requests' };

const NONE = '00000000-0000-0000-0000-000000000000';

// Students who tapped "Request access" on a locked course, lecture or review. The admin and the admin team see
// all of them; a teacher sees the requests for his own courses.
// Round 31: one card per request with everything needed to decide (student, what they asked for and its price,
// when, who contacted them), and the actions on the card itself: call, WhatsApp, the request chat,
// «تم التواصل», «فتح للطالب» (the same opening as before, through the database) and «رفض» with an optional reason.
// Tabs show counts, a search box finds a student by name, code or phone, and several requests can be opened at once.
export default async function Requests({ searchParams }) {
  const { sb, user, profile } = await requireViewer();
  const { lang, t } = await getT();
  // round 32: a teacher whose students pay the academy (not the teacher) does not handle requests; the admin opens
  if (profile.role === 'teacher' && !(await teacherCollects(sb, profile))) {
    return (
      <div className="band"><div className="wrap" style={{ maxWidth: 760 }}>
        <h2>{t('Access requests', 'طلبات فتح الكورسات')}</h2>
        <p className="panel">{t('The academy receives the payment and opens your courses for students. Your students appear in your list once their course is open.', 'الأكاديمية تستلم الدفع وتفتح كورساتك للطلاب، ويظهر الطالب في قائمتك بعد فتح الكورس له.')}</p>
      </div></div>
    );
  }
  const sp = (await searchParams) || {};
  const show = ['contacted', 'approved', 'declined', 'all'].includes(sp.show) ? sp.show : 'new';
  const mine = sp.mine === '1' && profile.role === 'admin';
  let ids = null;
  if (mine) {
    const [{ data: ss }, { data: own }] = await Promise.all([
      sb.from('staff_subjects').select('subject_id').eq('staff_id', user.id),
      sb.from('subjects').select('id').eq('teacher_id', user.id),
    ]);
    ids = [...new Set([...(ss || []).map((x) => x.subject_id), ...(own || []).map((x) => x.id)])];
    if (!ids.length) ids = [NONE];
  }
  const scoped = (q) => (ids ? q.in('subject_id', ids) : q);
  let q = scoped(sb.from('access_requests')
    .select('id, status, note, created_at, contacted_at, contacted_by, decided_at, student_id, subject_id, subjects(name, month_price, discount_on, discount_price), lessons(title, price, discount_on, discount_price), reviews(title, price, discount_on, discount_price, free)')
    .order('created_at', { ascending: show === 'new' || show === 'contacted' }).limit(300));
  if (show !== 'all') q = q.eq('status', show);
  const countOf = (k) => scoped(sb.from('access_requests').select('id', { count: 'exact', head: true }).eq('status', k));
  const [{ data: rows }, cNew, cCon] = await Promise.all([q, countOf('new'), countOf('contacted')]);
  const list = rows || [];
  const sids = [...new Set(list.map((r) => r.student_id))];
  const staffIds = [...new Set(list.map((r) => r.contacted_by).filter(Boolean))];
  const ad = supabaseAdmin();
  // student details and the request chats for the team (read on the server after the role check above)
  const [{ data: studs }, { data: staffP }, { data: chats }] = await Promise.all([
    sids.length ? ad.from('profiles').select('id, full_name, student_code, phone, whatsapp, email, avatar_path, hidden, universities(name, kind)').in('id', sids) : { data: [] },
    staffIds.length ? ad.from('profiles').select('id, full_name').in('id', staffIds) : { data: [] },
    list.length ? ad.from('chats').select('id, request_id').in('request_id', list.map((r) => r.id)) : { data: [] },
  ]);
  const who = Object.fromEntries((studs || []).map((s) => [s.id, s]));
  const staffName = Object.fromEntries((staffP || []).map((s) => [s.id, s.full_name]));
  const chatOf = Object.fromEntries((chats || []).map((c) => [c.request_id, c.id]));
  // who may open or decline: the admin, or the course's teacher when he takes the money himself
  const subjIds = [...new Set(list.map((r) => r.subject_id))];
  const canOpen = {};
  if (profile.role === 'admin') subjIds.forEach((s) => { canOpen[s] = true; });
  else if (profile.role === 'teacher') {
    const res = await Promise.all(subjIds.map((s) => sb.rpc('can_open_access', { sid: s })));
    subjIds.forEach((s, i) => { canOpen[s] = res[i]?.data === true; });
  }
  const priceOf = (r) => {
    const it = r.lessons?.title ? r.lessons : r.reviews?.title ? r.reviews : null;
    if (it) return it.free ? 0 : priceNow({ month_price: it.price, discount_on: it.discount_on, discount_price: it.discount_price });
    return r.subjects ? priceNow(r.subjects) : 0;
  };
  const waiting = (r) => r.status === 'new' || r.status === 'contacted';
  const insta = profile.role === 'admin' ? await firstInstaPay(sb).catch(() => null) : null;
  const noInsta = profile.role === 'admin' && !(insta && instaIsLink(insta.target));
  // round 32: «تم الاستلام» (the admin, or the admin team when "Access requests" is on for them): opens what was asked
  // for and writes the amount received; a later part of the price is added the same way on an opened request
  let canPay = profile.role === 'admin';
  if (profile.role === 'manager') {
    const { data: mp } = await sb.from('manager_perms').select('perms').eq('staff_id', user.id).maybeSingle();
    canPay = mgrOn(mp?.perms, 'requests');
  }
  const bulkOn = list.some((r) => waiting(r) && canOpen[r.subject_id]);

  const base = mine ? '/staff/requests?mine=1' : '/staff/requests';
  const href = (k) => (k === 'new' ? base : `${base}${mine ? '&' : '?'}show=${k}`);
  const n = (c) => (Number.isFinite(c?.count) ? c.count : null);
  const tabs = [['new', t('New', 'جديدة'), n(cNew)], ['contacted', t('Contacted', 'تم التواصل'), n(cCon)], ['approved', t('Opened', 'تم الفتح')], ['declined', t('Declined', 'مرفوضة')], ['all', t('All', 'الكل')]];

  return (
    <div className="band"><div className="wrap" style={{ maxWidth: 1000 }}>
      <h2>{t('Access requests', 'طلبات فتح الكورسات')}</h2>
      {noInsta && <p className="panel small">{t('No InstaPay link is set in «Support numbers», so students go to the request chat instead of InstaPay. Add a link of type InstaPay there.', 'لا يوجد رابط إنستاباي في «أرقام الدعم»، لذلك يتحول الطلاب لمحادثة الطلب بدل إنستاباي. أضف رابطًا من نوع «إنستاباي» هناك.')} <Link href="/staff/support">{t('Support numbers', 'أرقام الدعم')}</Link></p>}
      <RequestGuide kind="access" />
      <div className="rqtabs">
        {tabs.map(([k, l, c]) => <Link key={k} className={`rqtab ${show === k ? 'on' : ''}`} href={href(k)}>{l}{c ? <span className="rqn">{c}</span> : null}</Link>)}
      </div>

      {!list.length ? <p className="panel mut">{show === 'new' ? t('No new requests right now.', 'لا توجد طلبات جديدة الآن.') : t('Nothing here.', 'لا يوجد شيء هنا.')}</p> : (
        <div className="rqwrap">
          <div className="rqbar">
            <ListFilter placeholder={t('Find a student by name, code or phone', 'ابحث عن طالب بالاسم أو الكود أو الرقم')} empty={t('No one matches.', 'لا يوجد أحد بهذا البحث.')} />
            {bulkOn && (
              <form id="rqbulk" action={bulkApprove} className="rqbulk">
                <span className="small mut">{t('Tick requests, then', 'حدّد الطلبات ثم')}</span>
                <ConfirmButton className="btn sm" msg={t('Open the course for every ticked request?', 'فتح الكورس لكل الطلبات المحددة؟')}>{t('Open the ticked ones', 'فتح المحدد')}</ConfirmButton>
              </form>
            )}
          </div>
          {list.map((r) => {
            const s = who[r.student_id] || {};
            const st = REQ_STATUS[r.status] || REQ_STATUS.new;
            const item = reqItem(r, t);
            const price = priceOf(r);
            const can = !!canOpen[r.subject_id];
            const chat = chatOf[r.id];
            const phone = s.whatsapp || s.phone;
            return (
              <div className={`rqcard st-${r.status}${bulkOn ? ' pk' : ''}`} key={r.id} data-find={findText(s.full_name, s.email, s.student_code, s.phone, s.whatsapp)}>
                {bulkOn && <span className="rqpick">{can && waiting(r) ? <input type="checkbox" name="pick" value={r.id} form="rqbulk" aria-label={t('Tick this request', 'تحديد هذا الطلب')} /> : null}</span>}
                <Link href={`/staff/students/${r.student_id}`} aria-label={t('Full profile', 'البيانات كاملة')}><Avatar id={r.student_id} path={s.avatar_path} name={s.full_name} size={46} /></Link>
                <div className="rqmain">
                  <div className="rqtop">
                    <Link href={`/staff/requests/${r.id}`} className="plink"><b>{s.full_name || t('Student', 'طالب')}</b></Link>
                    {s.student_code ? <code dir="ltr">{s.student_code}</code> : null}
                    <span className={`tag ${st[2]}`}>{r.status === 'approved' ? t('Opened', 'تم الفتح') : t(st[0], st[1])}</span>
                  </div>
                  <div className="rqitem" dir="auto">{item}</div>
                  <div className="rqmeta small">
                    <span className="rqprice">{price > 0 ? fmtEGP(price, lang) : t('Free', 'مجاني')}</span>
                    {s.universities && <span>{trackName(s.universities, t)}</span>}
                    {s.phone && <span dir="ltr">{s.phone}</span>}
                    <span>{cairo(r.created_at, lang)}</span>
                    {r.status === 'contacted' && <span>{t('Contacted by', 'تواصل معه')} {staffName[r.contacted_by] || t('the team', 'الفريق')}</span>}
                  </div>
                  {r.note && <div className="rqnote small" dir="auto">{r.note}</div>}
                </div>
                <div className="rqacts">
                  <div className="rqcontact">
                    {s.phone && <a className="btn sm ghost" href={`tel:${s.phone}`}>{t('Call', 'اتصال')}</a>}
                    {phone && <a className="btn sm ghost" href={waLink(phone, reqWaText(lang, s.full_name, item))} target="_blank" rel="noopener noreferrer">WhatsApp</a>}
                    {chat && <Link className="btn sm ghost" href={`/staff/chats/${chat}`}>{t('Chat', 'المحادثة')}</Link>}
                  </div>
                  <div className="rqdo">
                    {r.status === 'new' && <form action={quickRequest}><input type="hidden" name="id" value={r.id} /><button className="btn sm ghost" type="submit" name="status" value="contacted">{t('Contacted', 'تم التواصل')}</button></form>}
                    {can && waiting(r) && <form action={quickRequest}><input type="hidden" name="id" value={r.id} /><button className="btn sm" type="submit" name="status" value="approved">{t('Open for the student', 'فتح للطالب')}</button></form>}
                    {can && waiting(r) && (
                      <details className="rqdecline">
                        <summary className="btn sm ghost">{t('Decline', 'رفض')}</summary>
                        <form action={quickRequest} className="rqreason">
                          <input type="hidden" name="id" value={r.id} />
                          <input name="reason" maxLength={300} placeholder={t('Reason (optional)', 'السبب (اختياري)')} dir="auto" />
                          <button className="btn sm del" type="submit" name="status" value="declined">{t('Decline', 'رفض')}</button>
                        </form>
                      </details>
                    )}
                    {canPay && !s.hidden && (waiting(r) || r.status === 'approved') && (
                      <details className="rqpay" open={waiting(r) && profile.role === 'manager'}>
                        <summary className="btn sm">{waiting(r) ? t('Payment received', 'تم الاستلام') : t('Add a payment', 'تسجيل دفعة')}</summary>
                        <form action={confirmPayment} className="rqreason">
                          <input type="hidden" name="id" value={r.id} />
                          <input name="amount" type="number" min="1" step="any" inputMode="decimal" required defaultValue={waiting(r) && price > 0 ? price : ''} aria-label={t('Amount received (EGP)', 'المبلغ المستلم (جنيه)')} placeholder={t('Amount', 'المبلغ')} />
                          <ConfirmButton className="btn sm" msg={t('Confirm you received this amount? The course opens for the student and the amount shows on their account and the teacher’s.', 'تأكيد استلام المبلغ؟ يتفتح الكورس للطالب ويظهر المبلغ عنده وعند المدرس.')}>{t('Confirm', 'تأكيد')}</ConfirmButton>
                        </form>
                      </details>
                    )}
                    {r.status === 'declined' && can && <form action={quickRequest}><input type="hidden" name="id" value={r.id} /><button className="btn sm ghost" type="submit" name="status" value="new">{t('Back to new', 'إرجاع إلى جديد')}</button></form>}
                    {!can && waiting(r) && <span className="small mut">{t('Opening is for the admin.', 'الفتح للمدير.')}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div></div>
  );
}
