import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

// The admin removed this device from the student's account: sign out here.
export async function GET(request) {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  return NextResponse.redirect(new URL('/login?device=removed', request.url), { headers: { 'Cache-Control': 'no-store' } });
}
