import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const ok = (s) => typeof s === 'string' && s.length > 0;

// The public key phones use to sign up for notifications (read at run time, so it always matches the server)
export async function GET() {
  return NextResponse.json({ key: process.env.VAPID_PUBLIC_KEY || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '' }, { headers: { 'Cache-Control': 'no-store' } });
}

// Save (POST) or forget (DELETE) this browser for phone / computer notifications of the signed-in user
export async function POST(req) {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json({ ok: false }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const endpoint = String(b?.endpoint || ''), p256dh = String(b?.keys?.p256dh || ''), auth = String(b?.keys?.auth || '');
    if (!endpoint.startsWith('https://') || endpoint.length > 1000 || !ok(p256dh) || p256dh.length > 200 || !ok(auth) || auth.length > 100) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const { error } = await sb.rpc('save_push', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth });
    return NextResponse.json({ ok: !error }, { status: error ? 400 : 200 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function DELETE(req) {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json({ ok: false }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const endpoint = String(b?.endpoint || '');
    if (endpoint) await sb.from('push_subs').delete().eq('endpoint', endpoint).eq('user_id', user.id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
