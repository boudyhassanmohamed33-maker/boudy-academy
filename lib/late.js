import 'server-only';
// Late on a lesson: the teacher's deadline passed and the student did not watch it to the end.
// late_scan (database) finds what is new: 'warn' = first warning, 'hold' = the grace hours passed and the account is on hold.
// Here we send the notifications: the student, the admins (on hold), and the parent's e-mail (only when e-mail is set up).
import { after } from 'next/server';
import { supabaseAdmin } from './supabase/admin';
import { pushTo } from './push';
import { mailReady, sendOne, lateHtml, unsubUrl } from './mail';

export async function lateNotify(rows) {
  const list = (rows || []).filter((r) => r?.student_id && r?.lesson_id && ['warn', 'hold'].includes(r.step));
  if (!list.length) return;
  const ad = supabaseAdmin();
  const ids = [...new Set(list.map((r) => r.student_id))];
  const lids = [...new Set(list.map((r) => r.lesson_id))];
  const [{ data: people }, { data: lessons }, { data: boss }] = await Promise.all([
    ad.from('profiles').select('id, full_name, student_code, parent_email, parent_optout').in('id', ids),
    ad.from('lessons').select('id, title, subjects(name)').in('id', lids),
    ad.from('profiles').select('id').eq('role', 'admin').eq('blocked', false).limit(5),
  ]);
  const P = Object.fromEntries((people || []).map((p) => [p.id, p]));
  const L = Object.fromEntries((lessons || []).map((l) => [l.id, l]));
  for (const r of list) {
    const st = P[r.student_id]; const l = L[r.lesson_id];
    if (!st || !l) continue;
    const hold = r.step === 'hold';
    try {
      await pushTo([st.id], hold
        ? { title: 'تم إيقاف الحساب مؤقتًا · Account on hold', body: `لم تُكمل «${l.title}» في موعدها. يجب أن يتواصل ولي الأمر مع الأكاديمية.`.slice(0, 160), url: '/on-hold', tag: `late-${l.id}` }
        : { title: 'تنبيه تأخير · You are late', body: `انتهى موعد مشاهدة «${l.title}». أكمل المشاهدة الآن لتجنّب إيقاف الحساب.`.slice(0, 160), url: `/watch/lesson/${l.id}`, tag: `late-${l.id}` });
      if (hold) await pushTo((boss || []).map((b) => b.id), { title: 'حساب موقوف للتأخير · Student on hold', body: `${st.full_name || st.student_code || ''} · ${l.title}`.slice(0, 160), url: `/staff/students/${st.id}`, tag: `hold-${st.id}` });
    } catch {}
    if (mailReady() && st.parent_email && !st.parent_optout) {
      try {
        const res = await sendOne(st.parent_email, hold ? `إيقاف مؤقت لحساب ${st.full_name || 'الطالب'} · أكاديمية BoUdy` : `تنبيه: تأخر ${st.full_name || 'الطالب'} في مشاهدة حصة · أكاديمية BoUdy`,
          lateHtml({ student: st.full_name || '', lesson: l.title, course: l.subjects?.name || '', hold }), unsubUrl('p', st.id));
        if (res.sent) await ad.rpc('late_mailed', { p_student: st.id, p_lesson: l.id });
      } catch {}
    }
  }
}

// the student's own pages look for him (one small query); the notifications go out after the page is sent.
// Returns true when the account has just gone on hold (the page then sends him to /on-hold).
export async function lateCheck(sb, studentId) {
  try {
    const { data } = await sb.rpc('late_scan', { p_student: studentId });
    const rows = Array.isArray(data) ? data : [];
    if (rows.length) after(() => lateNotify(rows));
    return rows.some((r) => r.step === 'hold');
  } catch { return false; }
}
