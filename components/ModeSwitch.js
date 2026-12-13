import { setMode } from '@/app/actions/mode';

// Two buttons at the top of the admin's menu: Management | My teaching
export default function ModeSwitch({ mode, lang = 'en', className = '' }) {
  const t = (en, ar) => (lang === 'ar' ? ar : en);
  return (
    <form action={setMode} className={`modesw ${className}`} role="group" aria-label={t('Mode', 'الوضع')}>
      <button type="submit" name="mode" value="manage" className={mode === 'manage' ? 'on' : ''} aria-pressed={mode === 'manage'}>{t('Management', 'الإدارة')}</button>
      <button type="submit" name="mode" value="teach" className={mode === 'teach' ? 'on' : ''} aria-pressed={mode === 'teach'}>{t('My teaching', 'التدريس')}</button>
    </form>
  );
}
