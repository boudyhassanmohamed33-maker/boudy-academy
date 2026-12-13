import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// Email confirmation and password-reset links land here
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  let next = url.searchParams.get('next') || '/subjects';
  if (!next.startsWith('/') || next.startsWith('//')) next = '/subjects';
  const sb = await supabaseServer();
  let ok = false;
  if (code) ok = !(await sb.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type) ok = !(await sb.auth.verifyOtp({ token_hash: tokenHash, type })).error;
  return NextResponse.redirect(new URL(ok ? next : '/login?e=link', url.origin));
}
