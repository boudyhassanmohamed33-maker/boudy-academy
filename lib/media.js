import 'server-only';
import { supabaseAdmin } from './supabase/admin';

// Short signed links for private pictures and files (exam pictures, answer photos). Returns { path: url }.
export async function signMany(bucket, paths, seconds = 3600) {
  const list = [...new Set((paths || []).filter((p) => typeof p === 'string' && p && !p.includes('..')))];
  if (!list.length) return {};
  try {
    const { data } = await supabaseAdmin().storage.from(bucket).createSignedUrls(list, seconds);
    return Object.fromEntries((data || []).filter((x) => x?.signedUrl && x.path).map((x) => [x.path, x.signedUrl]));
  } catch {
    return {};
  }
}
