import { getMe } from '@/lib/auth';
import { signMany } from '@/lib/media';
import WinnerPop from './WinnerPop';

// The latest winner the admin announced: every signed-in account sees the celebration once (then it stays on the game page).
export default async function WinnerShow() {
  try {
    const { sb, user, profile } = await getMe();
    if (!user || !profile || profile.blocked) return null;
    const { data: w } = await sb.from('quest_winners').select('id, code, avatar_path, prize, note, score, created_at')
      .eq('shown', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!w) return null;
    // older than 30 days: no more popups
    if (Date.now() - new Date(w.created_at).getTime() > 30 * 864e5) return null;
    const pics = await signMany('avatars', [w.avatar_path], 3600);
    return <WinnerPop id={w.id} code={w.code || ''} prize={w.prize || ''} note={w.note || ''} score={Number(w.score) || 0} photo={(w.avatar_path && pics[w.avatar_path]) || ''} />;
  } catch {
    return null;
  }
}
