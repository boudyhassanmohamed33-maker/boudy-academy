import 'server-only';
import { cookies } from 'next/headers';

// The admin works in one of two modes: Management (running the academy) or My teaching (his own courses and students).
export const MODE_COOKIE = 'ba-mode';
export async function getMode() {
  return (await cookies()).get(MODE_COOKIE)?.value === 'teach' ? 'teach' : 'manage';
}
