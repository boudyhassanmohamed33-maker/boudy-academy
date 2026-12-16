'use client';
import { useT } from '@/components/LangCtx';

// The "Join the draw" button that stays on the screen on every game screen of a player without a course or a pass.
// It goes to the paid entry (the amount and the transfer numbers come from the game settings).
export default function QuestJoinFab({ href = '#join' }) {
  const t = useT();
  return <a className="qfab" href={href}>🎟️ {t('Join the draw', 'اشترك في السحب')}</a>;
}
