'use client';
import { useActionState, useEffect, useRef, useState } from 'react';
import { createTask } from '@/app/actions/tasks';
import DateTimePick from '@/components/DateTimePick';
import { useT } from '@/components/LangCtx';
import { findText, matchFind } from '@/lib/find';

// The admin's "New task" form: who, what, how it is handed in and from / until when.
// The amount is set later, when the admin accepts the finished task.
export default function WorkForm({ team, courses, who = '', mode = 'admin' }) {
  const mgr = mode === 'manager';
  const t = useT();
  const [st, act, pending] = useActionState(createTask, null);
  const ref = useRef(null);
  const [kind, setKind] = useState('link');
  const [person, setPerson] = useState(who);
  const [find, setFind] = useState('');
  // typing a code / email / mobile that fits one person picks them
  const pickFind = (v) => {
    setFind(v);
    const hits = v.trim() ? team.filter((m) => matchFind(findText(m.full_name, m.email, m.student_code, m.phone), v)) : [];
    if (hits.length === 1) setPerson(hits[0].id);
  };
  const [course, setCourse] = useState('');
  const role = team.find((m) => m.id === person)?.role || '';
  const lessons = courses.find((c) => c.id === course)?.lessons || [];
  // a saved task clears the form for the next one
  useEffect(() => { if (st?.reset) { ref.current?.reset(); setCourse(''); } }, [st]);
  const groups = [['assistant', t('Scientific team', 'التيم العلمي')], ['manager', t('Admin team', 'التيم الإداري')], ['teacher', t('Teachers', 'المدرسون')], ['admin', t('Admins', 'المديرون')]];
  const admin = mode === 'admin';
  return (
    <form ref={ref} action={act} className="panel workform">
      <h3 style={{ margin: 0 }}>{t('New task', 'مهمة جديدة')}</h3>
      <div className="row2">
        <label className="f">{t('Team member', 'عضو الفريق')}
          <input type="search" className="listfind" value={find} onChange={(e) => pickFind(e.target.value)} placeholder={t('Code, email, mobile or name', 'الكود أو البريد أو الرقم أو الاسم')} autoComplete="off" dir="auto" />
          <select name="assignee" value={person} onChange={(e) => setPerson(e.target.value)} required>
            <option value="" disabled>{find.trim() ? t('Choose from the matches', 'اختر من النتائج') : t('Choose a team member', 'اختر عضو الفريق')}</option>
            {groups.map(([r, label]) => {
              const list = team.filter((m) => m.role === r && (m.id === person || matchFind(findText(m.full_name, m.email, m.student_code, m.phone), find)));
              return list.length ? <optgroup key={r} label={label}>{list.map((m) => <option key={m.id} value={m.id}>{m.full_name || m.email} · {m.email}</option>)}</optgroup> : null;
            })}
          </select></label>
        <label className="f">{t('Task title', 'عنوان المهمة')}
          <input name="title" required maxLength={160} placeholder={t('e.g. Upload the solution video of lecture 1', 'مثال: رفع فيديو حل واجب المحاضرة الأولى')} /></label>
      </div>
      <label className="f">{t('Details (optional)', 'التفاصيل (اختياري)')}
        <textarea name="details" rows={2} maxLength={2000} placeholder={t('What exactly is needed', 'المطلوب بالتحديد')} /></label>
      <div className="f">{t('How it is handed in', 'طريقة التسليم')}
        <span className="seg">
          {[['link', t('A link', 'رابط')], ['file', t('A file (PDF…)', 'ملف (PDF…)')], ['none', t('Just "Done"', 'زر «تم» فقط')], ...(role === 'manager' && admin ? [['signups', t('Follow sign-ups', 'متابعة التسجيلات')]] : [])].map(([k, label]) => (
            <label key={k} className={kind === k ? 'on' : ''}><input type="radio" name="proof_pick" value={k} checked={kind === k} onChange={() => setKind(k)} />{label}</label>
          ))}
        </span>
      </div>
      <input type="hidden" name="proof" value={kind === 'signups' ? 'none' : kind} />
      {kind === 'signups' && <input type="hidden" name="grant_kind" value="signups" />}
      {kind === 'signups' && <p className="small mut" style={{ margin: 0 }}>{t('Between the start and the end below, this admin team member can accept or decline new students. After the end it stops by itself.', 'بين البداية والنهاية المحددتين، يستطيع عضو التيم الإداري هذا قبول الطلاب الجدد أو رفضهم، وبعد النهاية يتوقف ذلك تلقائيًا.')}</p>}
      {kind === 'link' && (
        <div className="row2">
          <label className="f">{t('Lecture (optional)', 'المحاضرة (اختياري)')}
            <select value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">{t('Not linked to a lecture', 'غير مرتبطة بمحاضرة')}</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}{c.track ? ` · ${c.track}` : ''}</option>)}
            </select></label>
          {course && (
            <label className="f">&nbsp;
              <select name="lesson_id" defaultValue="" key={course} required>
                <option value="" disabled>{t('Choose the lecture', 'اختر المحاضرة')}</option>
                {lessons.map((l) => <option key={l.id} value={l.id}>{l.position}. {l.title}</option>)}
              </select></label>
          )}
        </div>
      )}
      {kind === 'link' && course && !mgr && (
        <label className="f">{t('Where the link goes when it is done', 'أين يُحفظ الرابط عند الإنجاز')}
          <select name="lesson_field" defaultValue="video">
            <option value="video">{t('Solution video of this lecture', 'فيديو الحل لهذه المحاضرة')}</option>
            <option value="solpdf">{t('Solution PDF of this lecture', 'PDF الحل لهذه المحاضرة')}</option>
            <option value="pdf">{t('Lecture PDF', 'PDF المحاضرة')}</option>
          </select>
          <span className="small mut">{t('Students see it on the lecture as soon as the task is done.', 'يظهر للطلاب على المحاضرة فور إنجاز المهمة.')}</span></label>
      )}
      <div className="row2">
        <label className="f">{t('Starts (empty = now)', 'البداية (فارغ = الآن)')}<DateTimePick name="starts_at" /></label>
        <label className="f">{kind === 'signups' ? t('Ends', 'النهاية') : t('Due (optional)', 'الموعد النهائي (اختياري)')}<DateTimePick name="due_at" /></label>
      </div>
      {admin && <p className="small mut" style={{ margin: 0 }}>{t('You set the amount after the task is done, when you accept it.', 'تحدد مبلغ المهمة بعد إنجازها، عند قبولها.')}</p>}
      {mgr && <p className="small mut" style={{ margin: 0 }}>{t('No money is attached. The admin is notified of this task. A lecture you pick is only a reference; nothing on it changes.', 'لا يرتبط بالمهمة أي مبلغ، ويصل المدير إشعار بها. المحاضرة التي تختارها للإشارة فقط ولا يتغير فيها شيء.')}</p>}
      {st?.error && <p className="err" role="alert" style={{ margin: 0 }}>{st.error}</p>}
      {st?.ok && <p className="okmsg" role="status" style={{ margin: 0 }}>{st.ok}</p>}
      <button className="btn" disabled={pending}>{pending ? t('Saving…', 'جارٍ الحفظ…') : t('Assign task', 'إسناد المهمة')}</button>
    </form>
  );
}
