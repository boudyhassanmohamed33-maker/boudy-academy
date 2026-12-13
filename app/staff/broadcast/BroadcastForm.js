'use client';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { sendBroadcast } from '@/app/actions/broadcast';
import { useT } from '@/components/LangCtx';

// Pick the students: tick a course to add all its students at once (untick to take them out),
// then add or remove anyone by name, code or email. The list on the right is exactly who gets it.
export default function BroadcastForm({ students, groups }) {
  const t = useT();
  const [st, act, pending] = useActionState(sendBroadcast, null);
  const [sel, setSel] = useState(() => new Set());
  const [subs, setSubs] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [body, setBody] = useState('');
  const sentAt = useRef(null);
  const byId = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s])), [students]);
  const subjectById = useMemo(() => Object.fromEntries(groups.flatMap((g) => g.subjects).map((s) => [s.id, s])), [groups]);

  useEffect(() => {
    if (st?.ok && st.at !== sentAt.current) { sentAt.current = st.at; setBody(''); setSel(new Set()); setSubs(new Set()); setQ(''); }
  }, [st]);

  const toggleSubject = (s) => {
    const on = !subs.has(s.id);
    const nextSubs = new Set(subs); on ? nextSubs.add(s.id) : nextSubs.delete(s.id);
    const next = new Set(sel);
    if (on) s.ids.forEach((id) => byId[id] && next.add(id));
    else {
      // keep a student who is also in another ticked course
      const keep = new Set([...nextSubs].flatMap((id) => subjectById[id]?.ids || []));
      s.ids.forEach((id) => { if (!keep.has(id)) next.delete(id); });
    }
    setSubs(nextSubs); setSel(next);
  };
  const flip = (id) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const all = () => setSel(new Set(students.map((s) => s.id)));
  const clear = () => { setSel(new Set()); setSubs(new Set()); };

  const needle = q.trim().toLowerCase();
  const found = needle.length < 2 ? [] : students.filter((s) =>
    s.name.toLowerCase().includes(needle) || s.code.toLowerCase().includes(needle) || s.email.toLowerCase().includes(needle)).slice(0, 30);
  const picked = [...sel].map((id) => byId[id]).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const fromSubs = [...subs].map((id) => subjectById[id]?.name).filter(Boolean);
  const extra = picked.length - new Set([...subs].flatMap((id) => subjectById[id]?.ids || []).filter((id) => sel.has(id))).size;
  const audience = picked.length === students.length && students.length > 1 ? t('All students', 'كل الطلاب')
    : [fromSubs.join(', '), extra > 0 ? t(`+${extra} picked`, `+${extra} مختار`) : ''].filter(Boolean).join(' ') || t(`${picked.length} picked`, `${picked.length} مختار`);

  return (
    <form action={act} className="bcast">
      <div className="bcol">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('1. Choose by course', '1. اختر حسب الكورس')}</h3>
          {!groups.length && <p className="small mut">{t('No course has students yet.', 'لا يوجد كورس به طلاب بعد.')}</p>}
          {groups.map((g) => (
            <div key={g.id} className="bgroup">
              <b className="small">{g.name}</b>
              <div className="bsubs">
                {g.subjects.map((s) => (
                  <label key={s.id} className={`bsub ${subs.has(s.id) ? 'on' : ''}`}>
                    <input type="checkbox" checked={subs.has(s.id)} onChange={() => toggleSubject(s)} />
                    <span>{s.name}</span><small>{s.ids.length}</small>
                  </label>
                ))}
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
            <button type="button" className="btn sm ghost" onClick={all}>{t(`All students (${students.length})`, `كل الطلاب (${students.length})`)}</button>
            <button type="button" className="btn sm ghost" onClick={clear} disabled={!sel.size}>{t('Clear', 'مسح الاختيار')}</button>
          </div>
        </div>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('2. Add or remove one student', '2. أضف أو احذف طالب')}</h3>
          <input className="f" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Name, student code or email', 'الاسم أو كود الطالب أو البريد')} aria-label={t('Find a student', 'ابحث عن طالب')} />
          {needle.length >= 2 && !found.length && <p className="small mut">{t('No student found.', 'لا يوجد طالب بهذا البحث.')}</p>}
          <div className="bfound">
            {found.map((s) => (
              <label key={s.id} className="bpick">
                <input type="checkbox" checked={sel.has(s.id)} onChange={() => flip(s.id)} />
                <span><b>{s.name || '—'}</b> <code dir="ltr">{s.code}</code><small dir="ltr">{s.email}</small></span>
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="bcol">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('3. Write the message', '3. اكتب الرسالة')}</h3>
          <div className="bfrom"><img src="/icons/icon-192.png" alt="" width="28" height="28" /><b>BoUdy Academy</b></div>
          <textarea name="body" rows={5} maxLength={2000} required dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('e.g. The Control Systems revision is tomorrow at 7 PM.', 'مثال: مراجعة الكنترول سيستم بكرة الساعة 7 مساءً.')} />
          <input type="hidden" name="ids" value={JSON.stringify([...sel])} />
          <input type="hidden" name="audience" value={audience.slice(0, 300)} />
          <p className="small"><b>{t(`${sel.size} ${sel.size === 1 ? 'student' : 'students'} will get it`, `هيوصل لـ ${sel.size} طالب`)}</b>{fromSubs.length ? ` · ${fromSubs.join('، ')}` : ''}</p>
          {st?.error && <p className="err" role="status">{st.error}</p>}
          {st?.ok && <p className="okmsg" role="status">{st.ok}</p>}
          <button className="btn" type="submit" disabled={pending || !sel.size || !body.trim()} style={{ width: '100%' }}>
            {pending ? t('Sending…', 'جارٍ الإرسال…') : t(`Send to ${sel.size}`, `إرسال إلى ${sel.size}`)}
          </button>
        </div>
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t(`Who gets it (${picked.length})`, `المستلمون (${picked.length})`)}</h3>
          {!picked.length && <p className="small mut">{t('Nobody yet. Tick a course or find a student.', 'لا أحد بعد. اختر كورس أو ابحث عن طالب.')}</p>}
          <div className="bchips">
            {picked.slice(0, 300).map((s) => (
              <span key={s.id} className="bchip">{s.name || s.code}<button type="button" onClick={() => flip(s.id)} aria-label={t(`Remove ${s.name}`, `حذف ${s.name}`)}>×</button></span>
            ))}
            {picked.length > 300 && <span className="small mut">{t(`and ${picked.length - 300} more`, `و${picked.length - 300} آخرين`)}</span>}
          </div>
        </div>
      </div>
    </form>
  );
}
