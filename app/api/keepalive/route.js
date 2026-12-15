import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { lateNotify } from '@/lib/late';
import { after } from 'next/server';

// Vercel calls this once a day (see vercel.json). It runs one tiny database read, so the free
// Supabase project sees activity every day and is not paused after a quiet week.
// If CRON_SECRET is set in Vercel, Vercel sends it and anyone else gets 401.
export const dynamic = 'force-dynamic';

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { error } = await supabaseAdmin().from('universities').select('id').limit(1);
  if (error) return NextResponse.json({ ok: false }, { status: 500 });
  // once a day: students late on a lesson deadline (warning, parent e-mail, then on hold)
  try {
    const { data: late } = await supabaseAdmin().rpc('late_scan');
    if (Array.isArray(late) && late.length) after(() => lateNotify(late));
  } catch {}
  return NextResponse.json({ ok: true, at: new Date().toISOString() });
}
