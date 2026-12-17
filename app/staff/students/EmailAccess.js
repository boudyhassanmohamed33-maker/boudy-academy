'use client';
import Ar from '@/components/Ar';
import { useActionState, useState } from 'react';
import { setAccessByEmail } from '@/app/actions/staff';
import { useT } from '@/components/LangCtx';
import { trackName } from '@/lib/tracks';
import StudentFind from '@/components/StudentFind';

// Two steps per student email:
//   1) "course entry": the student can enter the subject (lectures stay locked);
//   2) lectures: open chosen lectures (each with its video, PDF, solution) or all of them.
const SCOPES = [
  ['subject', ['Course entry', 'دخول الكورس'], ['Open course entry', 'فتح دخول الكورس'], ['Lock course', 'إغلاق الكورس']],
  ['some', ['Selected lessons', 'دروس محددة'], ['Open these lessons', 'فتح هذه الدروس'], ['Lock these lessons', 'إغلاق هذه الدروس']],
  ['all', ['All lessons', 'كل الدروس'], ['Open all lessons', 'فتح كل الدروس'], ['Lock all lessons', 'إغلاق كل الدروس']],
];

export default function EmailAccess({ subjects, subjectId, lessons }) {
  const t = useT();
  const tt = (p) => t(p[0], p[1]);
  const [st, act, pending] = useActionState(setAccessByEmail, null);
  const [sid, setSid] = useState(subjectId || (subjects?.length === 1 ? subjects[0].id : ''));
  const [scope, setScope] = useState('subject');
  const [who, setWho] = useState('');
  // a student picked from the live search goes on its own line (by code, or email when there is no code)
  const add = (s) => {
    const key = s.code || s.email;
    if (!key) return;
    setWho((w) => { const lines = w.split(/\n/).map((x) => x.trim()).filter(Boolean); return lines.includes(key) ? w : [...lines, key].join('\n'); });
  };
  const list = (subjectId ? lessons : subjects?.find((x) => x.id === sid)?.lessons) || [];
  const sorted = [...list].sort((a, b) => a.position - b.position);
  const cur = SCOPES.find(([k]) => k === scope);
  // courses grouped by track (Thanaweya Amma or the university), so the admin doesn't get lost
  const groups = [];
  for (const s of subjects || []) {
    const name = trackName(s.universities, t) || t('Other', 'أخرى');
    let g = groups.find((x) => x.name === name);
    if (!g) groups.push(g = { name, items: [] });
    g.items.push(s);
  }
  groups.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <form action={act} className="panel" style={{ marginBottom: 18 }}>
      <h3 style={{ marginTop: 0 }}>{t('Open or lock access', 'فتح أو قفل الوصول')}</h3>
      <div className="f">
        <span>{t('Find a student', 'ابحث عن طالب')} <small>{t('type and tap the student to add them', 'اكتب ثم اضغط على الطالب لإضافته')}</small></span>
        <StudentFind onPick={add} clearOnPick />
      </div>
      <label className="f">{t('Students', 'الطلاب')} <small>{t('Code, email or mobile, one per line', 'الكود أو البريد أو رقم الهاتف، واحد في كل سطر')}</small>
        <textarea name="emails" rows={3} dir="ltr" value={who} onChange={(e) => setWho(e.target.value)} placeholder={'BA7K2M9Q\nstudent@gmail.com\n01012345678'} required />
      </label>
      {subjectId ? <input type="hidden" name="subject_id" value={subjectId} /> : (
        <label className="f">{t('Course', 'الكورس')}
          <select name="subject_id" value={sid} onChange={(e) => { setSid(e.target.value); setScope('subject'); }} required>
            <option value="" disabled>{t('Select a course', 'اختر كورسًا')}</option>
            {groups.length > 1
              ? groups.map((g) => (
                <optgroup key={g.name} label={g.name}>
                  {g.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </optgroup>
              ))
              : (subjects || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        <Ar>اختر المادة</Ar></label>
      )}
      {sid && (
        <div className="opts" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', margin: '6px 0 10px' }}>
          {SCOPES.map(([k, label]) => (
            <label key={k}><input type="radio" name="scope" value={k} checked={scope === k} onChange={() => setScope(k)}
              disabled={k !== 'subject' && !sorted.length} /> {tt(label)}</label>
          ))}
        </div>
      )}
      <p className="small mut" style={{ marginTop: 0 }}>
        {scope === 'subject' && t('The student can enter the course; lessons stay locked.', 'يستطيع الطالب دخول الكورس، وتبقى الدروس مغلقة.')}
        {scope === 'some' && t('Opening a lesson also opens course entry.', 'فتح درس يفتح دخول الكورس أيضًا.')}
        {scope === 'all' && t('Includes lessons added later.', 'يشمل الدروس التي تُضاف لاحقًا.')}
      </p>
      {scope === 'some' && (
        <div className="box" style={{ marginBottom: 10 }}>
          {sorted.map((l, i) => (
            <label key={l.id} style={{ display: 'block', padding: '3px 0' }}>
              <input type="checkbox" name="lesson_id" value={l.id} /> {i + 1}. {l.title}
            </label>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" name="action" value="open" disabled={pending}>{tt(cur[2])}</button>
        <button className="btn sm del" name="action" value="lock" disabled={pending}>{tt(cur[3])}</button>
      </div>
      {st?.error && <p className="err">{st.error}</p>}
      {st?.ok && <p className="okmsg">{st.ok}</p>}
      {st?.missing?.length > 0 && (
        <p className="err">{t('No student account matches:', 'لا يوجد حساب طالب بهذه البيانات:')} <span dir="ltr">{st.missing.join(', ')}</span>{t('. Check it, or the student registers first.', '. راجعها، أو يسجّل الطالب أولًا.')}</p>
      )}
    </form>
  );
}
