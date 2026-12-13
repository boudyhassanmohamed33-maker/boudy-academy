'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

// On phones the menu folds behind a menu button; on wider screens its contents show as usual.
export default function MobileMenu({ label = 'Menu', closeLabel = 'Close menu', id = 'mmenu', children }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if (!open) return;
    const k = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);
  return (
    <>
      <button type="button" className={`hamb${open ? ' open' : ''}`} aria-expanded={open} aria-controls={id}
        aria-label={open ? closeLabel : label} onClick={() => setOpen((o) => !o)}>
        <span /><span /><span />
      </button>
      <div id={id} className={`pmenu${open ? ' open' : ''}`} onClick={(e) => { if (e.target.closest('a')) setOpen(false); }}>
        {children}
      </div>
      {open && <div className="pmshade" onClick={() => setOpen(false)} aria-hidden="true" />}
    </>
  );
}
