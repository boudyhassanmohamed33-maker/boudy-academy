// After a school student's exam is fully marked, send the parent (the e-mail the admin team added) a result card.
// Sent once per exam attempt; nothing happens without the mail settings, a parent e-mail, or when the parent stopped them.
import { supabaseAdmin } from './supabase/admin';
import { mailReady, sendOne, gradeHtml, unsubUrl } from './mail';

export async function mailParentResult(attemptId) {
  try {
    if (!mailReady() || !/^[0-9a-f-]{36}$/i.test(String(attemptId))) return;
    const ad = supabaseAdmin();
    const { data: a } = await ad.from('exam_attempts')
      .select('id, status, total, max_score, parent_mailed_at, student_id, exams(title, subjects(name))').eq('id', attemptId).maybeSingle();
    if (!a || a.status !== 'graded' || a.parent_mailed_at || !(Number(a.max_score) > 0)) return;
    const [{ data: st }, { data: fs }] = await Promise.all([
      ad.from('profiles').select('id, full_name, parent_email, parent_optout, is_test').eq('id', a.student_id).maybeSingle(),
      ad.from('fun_settings').select('parent_mail_on, parent_cheer_pct').eq('id', true).maybeSingle(),
    ]);
    if (!st?.parent_email || st.parent_optout || st.is_test || fs?.parent_mail_on === false) return;
    // mark first, so two quick calls never send twice
    const { data: mark } = await ad.from('exam_attempts').update({ parent_mailed_at: new Date().toISOString() })
      .eq('id', a.id).is('parent_mailed_at', null).select('id');
    if (!mark?.length) return;
    const score = Number(a.total) || 0; const max = Number(a.max_score) || 0;
    const cheer = max > 0 && (score / max) * 100 >= (Number(fs?.parent_cheer_pct) || 90);
    const html = gradeHtml({ student: st.full_name || '', exam: a.exams?.title || '', course: a.exams?.subjects?.name || '', score, max, cheer });
    const subject = cheer ? `🎉 نتيجة رائعة لـ ${st.full_name || 'الطالب'} · أكاديمية BoUdy` : `نتيجة امتحان ${st.full_name || 'الطالب'} · أكاديمية BoUdy`;
    const r = await sendOne(st.parent_email, subject, html, unsubUrl('p', st.id));
    if (!r.sent) await ad.from('exam_attempts').update({ parent_mailed_at: null }).eq('id', a.id);
  } catch { /* never break the exam because of an e-mail */ }
}
