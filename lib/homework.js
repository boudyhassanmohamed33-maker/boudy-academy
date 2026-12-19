import 'server-only';
import { supabaseAdmin } from '@/lib/supabase/admin';

// Homework files leave the server once a hand-in has been graded (round 32). The hand-in row stays with its
// note, grade and comments; only the uploaded photos and PDFs are deleted from the 'submissions' storage.
// ids: only these hand-ins (right after grading); without ids: every graded hand-in still holding files
// (the daily clean-up, which also catches any removal that failed). Answers how many hand-ins were cleared.
export async function removeGradedFiles(ids = null) {
  const ad = supabaseAdmin();
  let q = ad.from('lesson_submissions').select('id, files').not('reviewed_at', 'is', null).is('files_removed_at', null).limit(300);
  if (ids) {
    const list = [...new Set(ids)].filter(Boolean);
    if (!list.length) return 0;
    q = q.in('id', list);
  }
  const { data: rows, error } = await q;
  if (error || !rows?.length) return 0;
  const paths = rows.flatMap((r) => (Array.isArray(r.files) ? r.files : [])).filter((p) => typeof p === 'string' && p && !p.includes('..'));
  for (let i = 0; i < paths.length; i += 100) {
    const { error: e } = await ad.storage.from('submissions').remove(paths.slice(i, i + 100));
    if (e) return 0; // try again at the next clean-up; nothing is marked as removed
  }
  const { error: e2 } = await ad.from('lesson_submissions').update({ files_removed_at: new Date().toISOString() }).in('id', rows.map((r) => r.id));
  return e2 ? 0 : rows.length;
}

// a hand-in the student takes back before grading: its files go too
export async function removeFilesNow(paths) {
  const list = (paths || []).filter((p) => typeof p === 'string' && p && !p.includes('..'));
  if (!list.length) return;
  try { await supabaseAdmin().storage.from('submissions').remove(list); } catch { /* the row is gone either way */ }
}
