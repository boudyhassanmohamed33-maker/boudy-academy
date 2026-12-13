import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { pushTo, pushReady } from '@/lib/push';

export const dynamic = 'force-dynamic';

// "Send me a test notification": sends one notification to every device saved for the signed-in person
// and says what happened (devices saved, sent, refused), so a phone that gets nothing can be checked.
const last = new Map();
export async function POST() {
  try {
    const sb = await supabaseServer();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json({ ok: false, why: 'signin' }, { status: 401 });
    if (!pushReady()) return NextResponse.json({ ok: false, why: 'off' });
    const now = Date.now();
    if (now - (last.get(user.id) || 0) < 15000) return NextResponse.json({ ok: false, why: 'wait' });
    last.set(user.id, now);
    const { data: p } = await sb.from('profiles').select('lang, role').eq('id', user.id).maybeSingle();
    const ar = p?.lang === 'ar';
    const staff = ['admin', 'teacher', 'assistant', 'manager'].includes(p?.role);
    const r = await pushTo([user.id], {
      title: 'BoUdy Academy',
      body: ar ? 'تجربة إشعار: الإشعارات تعمل على هذا الجهاز.' : 'Test notification: notifications work on this device.',
      url: staff ? '/staff' : '/dashboard', tag: 'test',
    }, { detail: true });
    return NextResponse.json({ ok: r.sent > 0, devices: r.devices, sent: r.sent, failed: r.failed }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
