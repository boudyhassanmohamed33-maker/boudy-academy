'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { findStudents } from '@/app/actions/students';
import { useT } from '@/components/LangCtx';
import Avatar from '@/components/Avatar';

// A search box that shows matching student accounts while the staff member types (university ID, student code,
// name, email or mobile). Tapping one either opens that student (go) or hands it to the form around it (onPick).
// It asks the server only after a short pause in typing, never on a timer.
export default function StudentFind({ name, defaultValue = '', go = false, onPick, placeholder, clearOnPick = false, id }) {
  const t = useT();
  const router = useRouter();
  const [val, setVal] = useState(defaultValue);
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const seq = useRef(0);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const ask = (q) => {
    clearTimeout(timer.current);
    const n = ++seq.current;
    if (q.trim().length < 2) { setList([]); setDone(false); return; }
    timer.current = setTimeout(() => {
      start(async () => {
        const r = await findStudents(q).catch(() => []);
        if (n !== seq.current) return; // an older answer arrived after a newer search
        setList(Array.isArray(r) ? r : []);
        setActive(-1);
        setDone(true);
      });
    }, 250);
  };
  const pick = (s) => {
    setOpen(false);
    setActive(-1);
    if (onPick) onPick(s);
    if (clearOnPick) { setVal(''); setList([]); setDone(false); }
    if (go) router.push(`/staff/students?s=${s.id}`);
  };
  const onKey = (e) => {
    // in a picker (no name) Enter never sends the form around it; it picks the first match instead
    if (e.key === 'Enter' && !name) { e.preventDefault(); if (list.length) pick(list[active >= 0 ? active : 0]); return; }
    if (!open || !list.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % list.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? list.length - 1 : a - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(list[active]); }
    else if (e.key === 'Escape') setOpen(false);
  };
  const show = open && val.trim().length >= 2;
  return (
    <div className="sfind">
      <input id={id} type="search" name={name} value={val} autoComplete="off" dir="auto"
        placeholder={placeholder || t('Type an ID, code, name, email or mobile', 'اكتب الرقم الجامعي أو الكود أو الاسم أو البريد أو الهاتف')}
        role="combobox" aria-expanded={show} aria-autocomplete="list"
        onChange={(e) => { setVal(e.target.value); setOpen(true); ask(e.target.value); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKey} />
      {show && (
        <div className="sfind-list" role="listbox">
          {list.map((s, i) => (
            <button type="button" key={s.id} role="option" aria-selected={i === active} className={i === active ? 'on' : ''}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s)}>
              <Avatar id={s.id} path={s.avatar} name={s.name} size={32} />
              <span className="sf-main">
                <b>{s.name || s.email}</b>{s.test && <span className="tag test">TEST</span>}
                <small dir="ltr">{[s.code, s.must && `ID ${s.must}`, s.phone].filter(Boolean).join(' · ')}</small>
                <small className="mut" dir="ltr">{s.email}</small>
              </span>
            </button>
          ))}
          {pending && !list.length && <p className="small mut sf-note">{t('Searching…', 'جارٍ البحث…')}</p>}
          {!pending && done && !list.length && <p className="small mut sf-note">{t('No student matches.', 'لا يوجد طالب مطابق.')}</p>}
        </div>
      )}
    </div>
  );
}
