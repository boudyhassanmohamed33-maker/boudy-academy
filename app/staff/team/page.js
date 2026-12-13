import Link from 'next/link';
import { requireAdmin } from '@/lib/auth';
import { setStaffActive, removeStaff } from '@/app/actions/staff';
import { roleLabel } from '@/lib/roles';
import { since, cairo } from '@/lib/util';
import ConfirmButton from '@/components/Confirm';
import TeamForm from './TeamForm';

export const dynamic = 'force-dynamic';

// Admin only: who is on the team, what each one works on, and how they answer students
export default async function Team({ searchParams }) {
  const { sb } = await requireAdmin();
  const sp = await searchParams;
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString();
  const weekAgo = Date.now() - 7 * 864e5;
  const [{ data: staff }, { data: subs }, { data: links }, { data: replies }, { data: waiting }, { data: ended }] = await Promise.all([
    sb.from('profiles').select('id, full_name, email, phone, role, staff_track, blocked').in('role', ['teacher', 'assistant', 'admin']).order('role').order('full_name'),
    sb.from('subjects').select('id, name, universities(name, kind)').order('name'),
    sb.from('staff_subjects').select('staff_id, subject_id'),
    sb.from('chat_messages').select('sender_id, created_at').eq('from_staff', true).gte('created_at', monthAgo).order('created_at', { ascending: false }).limit(5000),
    sb.from('chats').select('id, title, waiting_since, subjects(name), student:profiles!chats_student_id_fkey(full_name)').eq('status', 'open').not('waiting_since', 'is', null).order('waiting_since').limit(10),
    sb.from('chats').select('ended_by').eq('status', 'ended').gte('ended_at', monthAgo).limit(5000),
  ]);
  const subjects = (subs || []).map((s) => ({ id: s.id, name: s.name, uni: s.universities?.kind === 'school' ? 'ثانوية عامة' : s.universities?.name || '', track: s.universities?.kind === 'school' ? 'school' : 'uni' }));
  const nameOf = Object.fromEntries(subjects.map((s) => [s.id, s.name]));
  const subjOf = {};
  (links || []).forEach((l) => { (subjOf[l.staff_id] ??= []).push(l.subject_id); });
  const stat = {};
  (replies || []).forEach((r) => {
    const s = (stat[r.sender_id] ??= { month: 0, week: 0, last: null });
    s.month++; if (new Date(r.created_at).getTime() >= weekAgo) s.week++; if (!s.last) s.last = r.created_at;
  });
  (ended || []).forEach((e) => { if (e.ended_by) (stat[e.ended_by] ??= { month: 0, week: 0, last: null }).ended = ((stat[e.ended_by].ended || 0) + 1); });
  const edit = sp?.edit ? (staff || []).find((x) => x.id === sp.edit && x.role !== 'admin') : null;
  return (
    <div className="band"><div className="wrap two">
      <div>
        <TeamForm subjects={subjects} edit={edit ? { ...edit, subjects: subjOf[edit.id] || [] } : null} />
        {edit && <p><Link href="/staff/team">‹ إلغاء التعديل</Link></p>}
        <div className="panel" style={{ marginTop: 16 }}>
          <h3 style={{ marginTop: 0 }}>طلبة مستنيين رد</h3>
          {!waiting?.length ? <p className="mut">مفيش حد مستني 👌</p> : (
            <div className="chatlist">
              {waiting.map((c) => (
                <Link key={c.id} className="chatrow" href={`/staff/chats/${c.id}`}>
                  <span><b>{c.title}</b><span className="small mut">{c.student?.full_name} · {c.subjects?.name}</span></span>
                  <span className="tag or">من {since(c.waiting_since)}</span>
                </Link>
              ))}
            </div>
          )}
          <p className="small" style={{ marginTop: 10 }}><Link href="/staff/chats">كل الشاتات</Link></p>
        </div>
      </div>
      <div>
        <h2>فريق العمل</h2>
        <p className="mut small">ردود آخر 7 أيام و30 يوم. اضغط «ردوده» علشان تقرا الشاتات اللي ردّ فيها.</p>
        <div className="cards">
          {(staff || []).map((t) => {
            const s = stat[t.id] || {};
            const mine = subjOf[t.id] || [];
            return (
              <div className={`staffcard ${t.blocked ? 'off' : ''}`} key={t.id}>
                <div className="top">
                  <span><b>{t.full_name || t.email}</b> <span className="tag">{roleLabel(t)}</span> {t.blocked && <span className="tag bad">موقوف</span>}<br /><span className="small mut" dir="ltr">{t.email} {t.phone}</span></span>
                </div>
                {t.role !== 'admin' && (
                  <span className="small">{mine.length ? mine.map((id) => nameOf[id]).filter(Boolean).join('، ') : t.role === 'assistant' ? 'كل المواد' : 'لسه مش نازل في مادة'}</span>
                )}
                <span className="small mut">ردود: {s.week || 0} الأسبوع ده · {s.month || 0} في 30 يوم · قفل {s.ended || 0} جلسة{s.last ? ` · آخر رد ${cairo(s.last)}` : ''}</span>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/chats?tab=all&by=${t.id}`}>ردوده</Link>
                  {t.role !== 'admin' && <>
                    <Link className="btn sm ghost" style={{ color: 'var(--ink)' }} href={`/staff/team?edit=${t.id}`}>تعديل</Link>
                    <form action={setStaffActive}>
                      <input type="hidden" name="id" value={t.id} /><input type="hidden" name="blocked" value={t.blocked ? 'false' : 'true'} />
                      <button className={t.blocked ? 'btn sm' : 'btn sm del'}>{t.blocked ? 'رجّعه' : 'إيقاف'}</button>
                    </form>
                    <form action={removeStaff}>
                      <input type="hidden" name="id" value={t.id} />
                      <ConfirmButton msg="شيله من الفريق؟ حسابه هيرجع حساب طالب عادي.">شيله من الفريق</ConfirmButton>
                    </form>
                  </>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div></div>
  );
}
