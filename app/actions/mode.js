'use server';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getMe } from '@/lib/auth';
import { MODE_COOKIE } from '@/lib/mode';

// The admin switches between Management and My teaching (kept on this device)
export async function setMode(fd) {
  const { profile } = await getMe();
  if (profile?.role !== 'admin' || profile.blocked) redirect('/staff');
  const mode = fd.get('mode') === 'teach' ? 'teach' : 'manage';
  (await cookies()).set(MODE_COOKIE, mode, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  redirect(mode === 'teach' ? '/staff/teach' : '/staff');
}
