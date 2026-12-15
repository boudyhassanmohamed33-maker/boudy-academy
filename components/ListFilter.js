'use client';
import { useRef, useState } from 'react';
import { matchFind } from '@/lib/find';

// A search box over a list the server already drew. Each row carries data-find="name email code mobile";
// rows that don't match are hidden. Finds a person by code, email, mobile or name.
export default function ListFilter({ placeholder, empty = '', children, className = '' }) {
  const box = useRef(null);
  const [q, setQ] = useState('');
  const [none, setNone] = useState(false);
  const run = (v) => {
    setQ(v);
    let shown = 0;
    // with no rows inside, it searches the rows beside it (same parent)
    const root = children ? box.current : box.current?.parentElement;
    root?.querySelectorAll('[data-find]').forEach((el) => {
      const ok = matchFind(el.getAttribute('data-find'), v);
      el.style.display = ok ? '' : 'none';
      if (ok) shown += 1;
    });
    setNone(!!v.trim() && shown === 0);
  };
  return (
    <div ref={box} className={className}>
      <input type="search" className="listfind" value={q} onChange={(e) => run(e.target.value)} placeholder={placeholder} autoComplete="off" dir="auto" />
      {none && empty && <p className="small mut" style={{ margin: '4px 0' }}>{empty}</p>}
      {children}
    </div>
  );
}
