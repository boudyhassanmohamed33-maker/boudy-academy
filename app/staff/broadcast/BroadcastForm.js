'use client';
import { useActionState, useEffect, useMemo, useRef, useState } from 'react';
import { sendBroadcast } from '@/app/actions/broadcast';
import { useT } from '@/components/LangCtx';

// First choose who gets it: everyone, students only, assistants only, teachers only, one person, or picked students.
// Picked students: tick a course to add all its students at once (untick to take them out),
// then add or remove anyone by name, code or email. Nobody can reply to these messages.
export default function BroadcastForm({ students, groups, people = [], counts = {}, startPerson = '' }) {
  const t = useT();
  const everyone = useMemo(() => [...students.map((s) => ({ ...s, role: t('Student', 'طالب') })), ...people], [students, people, t]);
  const [target, setTarget] = useState(startPerson ? 'person' : 'all');
  const [person, setPerson] = useState(startPerson);
  const [pq, setPq] = useState('');
  const [vanish, setVanish] = useState(!startPerson);
  const [st, act, pending] = useActionState(sendBroadcast, null);
  const [sel, setSel] = useState(() => new Set());
  const [subs, setSubs] = useState(() => new Set());
  const [q, setQ] = useState('');
  const [body, setBody] = useState('');
  const sentAt = useRef(null);
  const byId = useMemo(() => Object.fromEntries(students.map((s) => [s.id, s])), [students]);
  const subjectById = useMemo(() => Object.fromEntries(groups.flatMap((g) => g.subjects).map((s) => [s.id, s])), [groups]);

  useEffect(() => {
    if (st?.ok && st.at !== sentAt.current) { sentAt.current = st.at; setBody(''); setSel(new Set()); setSubs(new Set()); setQ(''); setPq(''); }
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

  const pick = (v) => { setTarget(v); setVanish(v === 'all'); };
  const TG = [
    ['all', t('Everyone', 'الجميع'), counts.all],
    ['students', t('Students only', 'الطلاب فقط'), counts.students],
    ['assistants', t('Assistants only', 'المساعدين فقط'), counts.assistants],
    ['teachers', t('Teachers only', 'المدرسين فقط'), counts.teachers],
    ['person', t('One person', 'شخص بعينه'), null],
    ['picked', t('Choose students', 'اختيار طلاب'), null],
  ];
  const pNeedle = pq.trim().toLowerCase();
  const pFound = pNeedle.length < 2 ? [] : everyone.filter((s) => s.name.toLowerCase().includes(pNeedle) || (s.code || '').toLowerCase().includes(pNeedle) || (s.email || '').toLowerCase().includes(pNeedle)).slice(0, 30);
  const chosen = everyone.find((s) => s.id === person);
  const howMany = target === 'picked' ? sel.size : target === 'person' ? (chosen ? 1 : 0) : Number(counts[target]) || 0;
  const label = TG.find((x) => x[0] === target)?.[1] || '';
  const aud = target === 'picked' ? audience : target === 'person' ? (chosen ? `${chosen.name} (${chosen.role})` : '') : label;

  return (
    <form action={act} className="bcast">
      <div className="panel btargets">
        <h3 style={{ marginTop: 0 }}>{t('1. Who gets it', '1. المستلمون')}</h3>
        <div className="bsubs" role="radiogroup" aria-label={t('Who gets it', 'المستلمون')}>
          {TG.map(([v, l, c]) => (
            <label key={v} className={`bsub ${target === v ? 'on' : ''}`}>
              <input type="radio" name="target" value={v} checked={target === v} onChange={() => pick(v)} />
              <span>{l}</span>{c != null && <small>{c}</small>}
            </label>
          ))}
        </div>
        <p className="small mut" style={{ margin: '8px 0 0' }}>{t('Everyone can read the message; nobody can reply to it.', 'الكل يقدر يقرأ الرسالة، ومحدش يقدر يرد عليها.')}</p>
      </div>
      {target === 'person' && (
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('2. Choose the person', '2. اختر الشخص')}</h3>
          <input type="hidden" name="person" value={person} />
          {chosen && <p className="okmsg" style={{ marginTop: 0 }}>{chosen.name || chosen.code} · {chosen.role}{chosen.code ? <> · <code dir="ltr">{chosen.code}</code></> : null}</p>}
          <input className="f" type="search" value={pq} onChange={(e) => setPq(e.target.value)} placeholder={t('Name, student code or email', 'الاسم أو كود الطالب أو البريد')} aria-label={t('Find a person', 'ابحث عن شخص')} />
          {pNeedle.length >= 2 && !pFound.length && <p className="small mut">{t('Nobody found.', 'لا يوجد نتائج.')}</p>}
          <div className="bfound">
            {pFound.map((s) => (
              <label key={s.id} className="bpick">
                <input type="radio" name="pp" checked={person === s.id} onChange={() => setPerson(s.id)} />
                <span><b>{s.name || '—'}</b> <small>{s.role}</small> {s.code ? <code dir="ltr">{s.code}</code> : null}<small dir="ltr">{s.email}</small></span>
              </label>
            ))}
          </div>
        </div>
      )}
      {target === 'picked' && (<>
      <div className="bcol">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('2. Choose by course', '2. اختر حسب الكورس')}</h3>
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
          <h3 style={{ marginTop: 0 }}>{t('3. Add or remove one student', '3. أضف أو احذف طالب')}</h3>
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
      </>)}
      <div className="bcol">
        <div className="panel">
          <h3 style={{ marginTop: 0 }}>{t('Write the message', 'اكتب الرسالة')}</h3>
          <div className="bfrom"><img src="/icons/icon-192.png" alt="" width="28" height="28" /><b>BoUdy Academy</b></div>
          <textarea name="body" rows={5} maxLength={2000} required dir="auto" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t('e.g. The Control Systems revision is tomorrow at 7 PM.', 'مثال: مراجعة الكنترول سيستم بكرة الساعة 7 مساءً.')} />
          <input type="hidden" name="ids" value={target === 'picked' ? JSON.stringify([...sel]) : '[]'} />
          <input type="hidden" name="audience" value={aud.slice(0, 300)} />
          <label className="chk" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '6px 0' }}>
            <input type="checkbox" name="vanish" checked={vanish} onChange={(e) => setVanish(e.target.checked)} />
            <span className="small">{t('Delete it 24 hours after it is read', 'تُحذف بعد 24 ساعة من قراءتها')}</span>
          </label>
          <p className="small"><b>{target === 'person' ? (chosen ? t(`Goes to ${chosen.name}`, `هتوصل إلى ${chosen.name}`) : t('Choose the person first.', 'اختر الشخص أولًا.'))
            : t(`${howMany} will get it`, `هتوصل إلى ${howMany}`)}</b>{target === 'picked' && fromSubs.length ? ` · ${fromSubs.join('، ')}` : ''}</p>
          {st?.error && <p className="err" role="status">{st.error}</p>}
          {st?.ok && <p className="okmsg" role="status">{st.ok}</p>}
          <button className="btn" type="submit" disabled={pending || !howMany || !body.trim()} style={{ width: '100%' }}>
            {pending ? t('Sending…', 'جارٍ الإرسال…') : t('Send', 'إرسال')}
          </button>
        </div>
      </div>
    </form>
  );
}
