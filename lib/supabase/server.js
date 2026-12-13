import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Supabase client that acts as the signed-in user (respects the database security rules)
export async function supabaseServer() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a page: proxy refreshes the session */ }
        },
      },
    }
  );
}
