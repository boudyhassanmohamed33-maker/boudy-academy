import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { BUILTIN_FACULTIES, rememberFaculties } from '@/lib/tracks';

// The faculties list changes rarely, so it is read at most once every 10 minutes per server (and right away after
// the admin changes it). Nothing here reads cookies, so the cached copy is the same for everyone.
const load = unstable_cache(async () => {
  try {
    const { data, error } = await supabaseAdmin().from('faculties').select('key, name_en, name_ar, position, active').order('position').order('key');
    if (error || !Array.isArray(data) || !data.length || !data.every((r) => r && typeof r.key === 'string')) return null;
    return data;
  } catch { return null; }
}, ['faculties-v1'], { revalidate: 600, tags: ['faculties'] });

// every faculty, hidden ones included (for labels and the admin page)
export const getFaculties = cache(async () => {
  const rows = (await load()) || BUILTIN_FACULTIES;
  rememberFaculties(rows);
  return rows;
});

// the ones students and courses can pick
export const activeFaculties = async () => (await getFaculties()).filter((f) => f.active !== false);

// is this key a faculty that can be chosen now?
export const isFaculty = async (key) => !!key && (await activeFaculties()).some((f) => f.key === key);
