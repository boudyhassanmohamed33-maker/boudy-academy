'use client';
// Hides or shows the side menu (wide screens). The choice is remembered on this device.
export default function SideToggle({ label, className, children }) {
  function flip() {
    const shell = document.querySelector('.shell');
    if (!shell) return;
    const hide = !shell.classList.contains('sidehid');
    shell.classList.toggle('sidehid', hide);
    document.cookie = `ba-side=${hide ? 'hidden' : 'shown'};path=/;max-age=31536000;samesite=lax`;
  }
  return <button type="button" className={className} aria-label={label} title={label} onClick={flip}>{children}</button>;
}
