import Link from 'next/link';
import ActForm from '@/components/ActForm';
import { makeCoAdmin, removeCoAdmin } from '@/app/actions/coadmin';
import { getT } from '@/lib/lang';
import { getFaculties } from '@/lib/faculties';
import { requireAdminOrManager } from '@/lib/auth';
import { savePermissions, saveManagerPerms, resetManagerLessons } from '@/app/actions/manage';
import { MGR_PERMS, mgrOn } from '@/lib/mgr';
import { fmtEGP } from '@/lib/util';
import { setStaffActive, removeStaff } from '@/app/actions/staff';
import { staffName, roleLabel } from '@/lib/roles';
import { since, cairo } from '@/lib/util';
import ConfirmButton from '@/components/Confirm';
import TeamForm from './TeamForm';
import ContactForm from './ContactForm';
import { deleteContact } from '@/app/actions/admin';
import { trackName, sortTracks, courseScope } from '@/lib/tracks';
import ListFilter from '@/components/ListFilter';
import { findText } from '@/lib/find';

export const dynamic = 'force-dynamic';

// The admin (and the admin team, read only): who is on the team, what each one works on, and how they work
export default async function Team({ searchParams }) {
  const { lang, t } = await getT();
  await getFaculties(); // names of added faculties for the labels below
  const { sb, profile } = await requireAdminOrManager();
  const admin = profile.role === 'admin';
  const sp = await searchParams;
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const weekAgo = Date.now() - 7 * 864e5;
  const now = new Date(Date.now() + 6e4).toISOString();
  const [{ data: staff }, { data: subs }, { data: links }, { data: replies }, { data: waiting }, { data: ended }, { data: contacts }, { data: perms }, { data: mperms }, { data: s7 }, { data: s30 }, { data: ledger }] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, phone, student_code, role, staff_track, blocked, avatar_path, is_test').in('role', ['teacher', 'assistant', 'admin', 'manager', 'sales']).is('removed_at', null).order('role').order('full_name'),
    sb.from('subjects').select('id, name, level, faculty, published, university_id, universities(id, name, kind, position)').order('name'),
    sb.from('staff_subjects').select('staff_id, subject_id'),
    sb.from('chat_messages').select('sender_id, created_at').eq('from_staff', true).gte('created_at', monthAgo).order('created_at', { ascending: false }).limit(5000),
    sb.from('chats').select('id, title, waiting_since, subjects(name), student:profiles!chats_student_id_fkey(full_name)').eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since').limit(10),
    sb.from('chats').select('ended_by').eq('status', 'ended').gte('ended_at', monthAgo).limit(5000),
    admin ? sb.from('team_contacts').select('id, name, job, phone, note').order('name') : { data: [] },
    // the admin team sees who has which extra job, never the price per session (database rule)
    admin ? sb.from('staff_permissions').select('staff_id, can_upload_pdf, can_grade, can_upload_video, session_price') : sb.rpc('team_jobs'),
    sb.from('manager_perms').select('staff_id, perms'),
    sb.rpc('staff_stats', { p_from: new Date(weekAgo).toISOString(), p_to: now }),
    sb.rpc('staff_stats', { p_from: monthAgo, p_to: now }),
    // balances: the admin only
    admin ? sb.from('pay_ledger').select('staff_id, kind, amount').limit(20000) : { data: [] },
  ]);
  const permOf = Object.fromEntries((perms || []).map((p) => [p.staff_id, p]));
  const mpOf = Object.fromEntries((mperms || []).map((p) => [p.staff_id, p.perms]));
  const st7 = Object.fromEntries((s7 || []).map((x) => [x.staff_id, x]));
  const st30 = Object.fromEntries((s30 || []).map((x) => [x.staff_id, x]));
  const bal = {};
  (ledger || []).forEach((l) => { bal[l.staff_id] = (bal[l.staff_id] || 0) + (['session', 'bonus', 'wage'].includes(l.kind) ? 1 : -1) * Number(l.amount); });
  const hm = (m) => { m = Number(m) || 0; return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  // every course, track by track (MUST, Thanaweya Amma, 3rd prep, other universities), with its year if it has one
  const trackOrder = sortTracks([...new Map((subs || []).filter((s) => s.universities).map((s) => [s.universities.id, s.universities])).values()]).map((u) => u.id);
  const subjects = (subs || [])
    .map((s) => ({ id: s.id, name: s.name, published: s.published, trackId: s.university_id, uni: trackName(s.universities, t) || '', scope: courseScope(s, t) }))
    .sort((a, b) => trackOrder.indexOf(a.trackId) - trackOrder.indexOf(b.trackId) || String(a.scope).localeCompare(String(b.scope)) || a.name.localeCompare(b.name));
  const nameOf = Object.fromEntries(subjects.map((s) => [s.id, `${s.name}${s.scope ? ` · ${s.scope}` : ''} (${s.uni})`]));
  // registered accounts the admin can pick from (not the admin, not removed)
  const { data: accRows } = admin ? await sb.from('profiles').select('id, email, phone, full_name, role, student_code, is_test').neq('role', 'admin').is('removed_at', null).order('created_at', { ascending: false }).limit(5000) : { data: [] };
  const accounts = (accRows || []).filter((a) => a.email).map((a) => ({ id: a.id, email: a.email, full_name: a.full_name || '', role: a.role, student_code: a.student_code || '', phone: a.phone || '', is_test: !!a.is_test }));
  const subjOf = {};
  (links || []).forEach((l) => { (subjOf[l.staff_id] ??= []).push(l.subject_id); });
  const stat = {};
  (replies || []).forEach((r) => {
    const s = (stat[r.sender_id] ??= { month: 0, week: 0, last: null });
    s.month++; if (new Date(r.created_at).getTime() >= weekAgo) s.week++; if (!s.last) s.last = r.created_at;
  });
  (ended || []).forEach((e) => { if (e.ended_by) (stat[e.ended_by] ??= { month: 0, week: 0, last: null }).ended = ((stat[e.ended_by].ended || 0) + 1); });
  // the academy owner (main admin) manages the co-admins, who have the same powers as the admin
  const { data: admins } = profile.is_owner ? await sb.from('profiles').select('id, full_name, email, is_owner').eq('role', 'admin').eq('is_test', false).is('removed_at', null).order('full_name') : { data: null };
  const edit = sp?.edit ? (staff || []).find((x) => x.id === sp.edit && x.role !== 'admin') : null;
  return (
    <div className="band"><div className="wrap two">
      <div>
        {admin && <TeamForm subjects={subjects} accounts={accounts} edit={edit ? { ...edit, subjects: subjOf[edit.id] || [] } : null} />}
        {admin && edit && <p><Link href="/staff/team">{t('‹ Cancel editing', '‹ إلغاء التعديل')}</Link></p>}
        <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {admin && <Link className="btn sm" href="/staff/pay">{t('Team pay', 'مستحقات الفريق')}</Link>}
          <Link className="btn sm dark" href="/staff/work">{admin ? t('Tasks', 'المهام') : t('Team tasks', 'مهام الفريق')}</Link>
          {!admin && <Link className="btn sm" href="/staff/pay-requests">{t('Bonus and deduction requests', 'طلبات البونص والخصم')}</Link>}
          <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href="/staff/review">{t('Chat review', 'مراجعة المحادثات')}</Link>
        </p>
        {profile.is_owner && (
          <div className="panel" style={{ marginTop: 16 }}>
            <h3 style={{ marginTop: 0 }}>{t('Co-admins', 'المديرون المشاركون')}</h3>
            <p className="small mut">{t('A co-admin has the same powers as you (team, tasks, students, courses, pay). Only you can add or remove co-admins, and no one can suspend or change your account.', 'المدير المشارك له نفس صلاحياتك (الفريق والمهام والطلاب والكورسات والمستحقات). أنت فقط من يضيف المديرين المشاركين أو يزيلهم، ولا يستطيع أحد إيقاف حسابك أو تغييره.')}</p>
            {(admins || []).filter((a) => !a.is_owner).map((a) => (
              <form key={a.id} action={removeCoAdmin} className="workrow" style={{ marginBottom: 8 }}>
                <input type="hidden" name="id" value={a.id} />
                <span><b>{a.full_name || a.email}</b> <span className="small mut" dir="ltr">{a.email}</span></span>
                <span className="acts">
                  <select name="role" defaultValue="manager" aria-label={t('Back to', 'يعود إلى')}>
                    <option value="manager">{t('Back to the admin team', 'يعود للتيم الإداري')}</option>
                    <option value="assistant">{t('Back to the scientific team', 'يعود للتيم العلمي')}</option>
                    <option value="teacher">{t('Back to teacher', 'يعود مدرسًا')}</option>
                  </select>
                  <ConfirmButton msg={t('Remove admin powers from this account?', 'إزالة صلاحيات المدير من هذا الحساب؟')}>{t('Remove co-admin', 'إزالة المدير المشارك')}</ConfirmButton>
                </span>
              </form>
            ))}
            <ActForm action={makeCoAdmin} submit={t('Make co-admin', 'تعيين مديرًا مشاركًا')}>
              <label className="f">{t('Code, email or mobile of a team member', 'كود عضو الفريق أو بريده أو رقمه')}<input name="email" required dir="ltr" maxLength={200} placeholder="BA7K2M9Q · name@gmail.com · 010..." /></label>
            </ActForm>
          </div>
        )}
        <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{t('Students awaiting a reply', 'طلاب بانتظار الرد')}</h3>
          {!waiting?.length ? <p className="mut">{t('No one is waiting.', 'لا يوجد أحد في الانتظار.')}</p> : (
            <div className="chatlist">
              {waiting.map((c) => (
                <Link key={c.id} className="chatrow" href={`/staff/chats/${c.id}`}>
                  <span><b>{c.title}</b><span className="small mut">{c.student?.full_name} · {c.subjects?.name}</span></span>
                  <span className="tag or">{since(c.waiting_since, lang)}</span>
                </Link>
              ))}
            </div>
          )}
          <p className="small" style={{ marginTop: 10 }}><Link href="/staff/chats">{t('All chats', 'كل المحادثات')}</Link></p>
        </div>
        {admin && <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>{t('Office team phone numbers', 'أرقام فريق المكتب')}</h3>
          <p className="small mut">{t('Only you see this list. People here do not need an account on the site.', 'هذه القائمة تظهر لك فقط، ولا يحتاج هؤلاء إلى حساب على الموقع.')}</p>
          {contacts?.length ? (
            <div className="contacts">
              {contacts.map((c) => (
                <div className="contact" key={c.id}>
                  <span><b>{c.name}</b>{c.job && <span className="small mut"> · {c.job}</span>}<br /><a href={`tel:${c.phone.replace(/\s/g, '')}`} dir="ltr">{c.phone}</a>{c.note && <span className="small mut"> · {c.note}</span>}</span>
                  <form action={deleteContact}><input type="hidden" name="id" value={c.id} /><ConfirmButton msg={t(`Remove ${c.name} from the list?`, `إزالة ${c.name} من القائمة؟`)}>{t('Remove', 'إزالة')}</ConfirmButton></form>
                </div>
              ))}
            </div>
          ) : <p className="mut">{t('No numbers saved yet.', 'لا توجد أرقام محفوظة بعد.')}</p>}
          <ContactForm />
        </div>}
      </div>
      <div>
        <h2>{t('Team', 'الفريق')}</h2>
        
        <ListFilter placeholder={t('Find a team member by code, email, mobile or name', 'ابحث عن عضو بالكود أو البريد أو الرقم أو الاسم')} empty={t('No one matches.', 'لا يوجد أحد بهذا البحث.')}>
        <div className="cards">
          {(staff || []).map((m) => {
            const s = stat[m.id] || {};
            const mine = subjOf[m.id] || [];
            return (
              <div className={`staffcard ${m.blocked ? 'off' : ''}`} key={m.id} data-find={findText(m.full_name, m.email, m.student_code, m.phone)}>
                <div className="top">
                  <span><b>{staffName(m, lang) || m.email}</b> <span className="tag">{roleLabel(m, lang)}</span> {m.is_test && <span className="tag test">TEST</span>} {m.blocked && <span className="tag bad">{t('Suspended', 'موقوف')}</span>}<br /><span className="small mut">{m.email}{m.phone ? <> · <a href={`tel:${m.phone}`}>{m.phone}</a></> : ` · ${t('no mobile yet', 'لا يوجد هاتف بعد')}`}</span></span>
                </div>
                {m.role !== 'admin' && (
                  <span className="small">{mine.length ? mine.map((id) => nameOf[id]).filter(Boolean).join(', ') : m.role === 'assistant' ? t('All courses', 'كل الكورسات') : t('No courses assigned', 'لا توجد كورسات مسندة')}</span>
                )}
                {['teacher', 'assistant', 'admin'].includes(m.role) ? (
                  <span className="small mut">{t('7 days:', 'آخر 7 أيام:')} {st7[m.id]?.replies ?? s.week ?? 0} {t('replies', 'رد')} · {st7[m.id]?.chats_answered ?? 0} {t('chats answered', 'محادثة تم الرد عليها')} · {st7[m.id]?.chats_ended ?? 0} {t('closed', 'منتهية')} · {t('active', 'نشط')} {hm(st7[m.id]?.minutes)}<br />
                    {t('30 days:', 'آخر 30 يومًا:')} {st30[m.id]?.replies ?? s.month ?? 0} {t('replies', 'رد')} · {st30[m.id]?.chats_answered ?? 0} {t('chats answered', 'محادثة تم الرد عليها')} · {st30[m.id]?.chats_ended ?? 0} {t('closed', 'منتهية')} · {t('active', 'نشط')} {hm(st30[m.id]?.minutes)}{s.last ? ` · ${t('last reply', 'آخر رد')} ${cairo(s.last, lang)}` : ''}</span>
                ) : (
                  <span className="small mut">{t('Active:', 'نشط:')} {hm(st7[m.id]?.minutes)} {t('in 7 days', 'في 7 أيام')} · {hm(st30[m.id]?.minutes)} {t('in 30 days', 'في 30 يومًا')}</span>
                )}
                {admin && m.role === 'assistant' && (
                  <span className="small">{t('Balance', 'الرصيد')}{' '}<b>{fmtEGP(bal[m.id] || 0, lang)}</b> · {t('price per session', 'سعر الجلسة')} {permOf[m.id]?.session_price != null ? fmtEGP(permOf[m.id].session_price, lang) : t('general', 'العام')} · <Link href={`/staff/pay?who=${m.id}`}>{t('Pay', 'صرف')}</Link></span>
                )}
                {m.role === 'assistant' && (admin ? (
                  <form action={savePermissions} className="perms">
                    <input type="hidden" name="staff_id" value={m.id} />
                    <span className="small mut">{t('Extra tasks for this scientific team member (off until you switch them on). Each upload comes to you in Scientific team uploads, where you write the bonus.', 'مهام إضافية لعضو التيم العلمي هذا (متوقفة حتى تفعّلها). كل ما يرفعه يصلك في «رفع التيم العلمي» وتكتب له المكافأة هناك.')}</span>
                    <label><input type="checkbox" name="can_upload_pdf" defaultChecked={!!permOf[m.id]?.can_upload_pdf} />{' '}{t('Add lecture and solution PDFs', 'إضافة ملفات PDF للمحاضرات والحلول')}</label>
                    <label><input type="checkbox" name="can_grade" defaultChecked={!!permOf[m.id]?.can_grade} />{' '}{t('Grade written answers', 'تصحيح الإجابات المكتوبة')}</label>
                    <label><input type="checkbox" name="can_upload_video" defaultChecked={!!permOf[m.id]?.can_upload_video} />{' '}{t('Add section and homework solution videos', 'إضافة فيديوهات حل السكشن والواجب')}</label>
                    <button className="btn sm">{t('Save tasks', 'حفظ المهام')}</button>
                  </form>
                ) : (
                  <span className="small mut">{t('Tasks:', 'المهام:')} {[permOf[m.id]?.can_upload_pdf && t('PDFs', 'ملفات PDF'), permOf[m.id]?.can_grade && t('grading', 'التصحيح'), permOf[m.id]?.can_upload_video && t('solution videos', 'فيديوهات الحل')].filter(Boolean).join('، ') || t('chats only', 'المحادثات فقط')}</span>
                ))}
                {m.role === 'manager' && admin && (
                  <details className="mgrperms">
                    <summary className="small"><b>{t('What this admin team member can open', 'ما يستطيع عضو التيم الإداري هذا فتحه')}</b> · {MGR_PERMS.filter((p) => mgrOn(mpOf[m.id], p.key)).length}/{MGR_PERMS.length}</summary>
                    <form action={saveManagerPerms} className="perms">
                      <input type="hidden" name="staff_id" value={m.id} />
                      <span className="small mut">{t('What you switch off disappears from their menu and its pages close. The last two are your own powers and start off.', 'ما تغلقه يختفي من قائمته وتُغلق صفحاته. آخر بندين من صلاحياتك أنت ويبدآن مغلقين.')}</span>
                      {MGR_PERMS.map((p) => (
                        <label key={p.key}><input type="checkbox" name={`p_${p.key}`} defaultChecked={mgrOn(mpOf[m.id], p.key)} />{' '}{t(p.en, p.ar)}</label>
                      ))}
                      <button className="btn sm">{t('Save switches', 'حفظ الصلاحيات')}</button>
                    </form>
                    {mgrOn(mpOf[m.id], 'lesson_view') && (
                      <form action={resetManagerLessons} style={{ marginTop: 6 }}>
                        <input type="hidden" name="staff_id" value={m.id} />
                        <span className="small mut">{t('Each lesson opens for them once (3 hours from the first open). ', 'كل حصة تُفتح له مرة واحدة (3 ساعات من أول فتح). ')}</span>
                        <button className="btn sm ghost" style={{ color: 'var(--ink)' }}>{t('Give every lesson once more', 'السماح بمشاهدة كل الحصص مرة أخرى')}</button>
                      </form>
                    )}
                  </details>
                )}
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {['teacher', 'assistant', 'admin'].includes(m.role) && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/review?who=${m.id}`}>{t('Chats', 'المحادثات')}</Link>}
                  {m.role === 'assistant' && <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/shifts#s-${m.id}`}>{t('Working hours', 'مواعيد العمل')}</Link>}
                  {admin && m.role !== 'admin' && <>
                    <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/team?edit=${m.id}`}>{t('Edit', 'تعديل')}</Link>
                    <form action={setStaffActive}>
                      <input type="hidden" name="id" value={m.id} /><input type="hidden" name="blocked" value={m.blocked ? 'false' : 'true'} />
                      <button className={m.blocked ? 'btn sm' : 'btn sm del'}>{m.blocked ? t('Reinstate', 'إعادة التفعيل') : t('Suspend', 'إيقاف')}</button>
                    </form>
                    <form action={removeStaff}>
                      <input type="hidden" name="id" value={m.id} />
                      <ConfirmButton msg={t('Remove from the team? The account becomes a regular student account.', 'إزالة من الفريق؟ سيصبح الحساب حساب طالب عاديًا.')}>{t('Remove', 'إزالة')}</ConfirmButton>
                    </form>
                  </>}
                </span>
              </div>
            );
          })}
        </div>
        </ListFilter>
      </div>
    </div></div>
  );
}
