import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { mgrKeyOf, mgrOn, mgrNever } from './lib/mgr';

const STUDENT_AREAS = ['/dashboard', '/universities', '/subjects', '/lesson', '/ask', '/account', '/pay', '/watch', '/read', '/exams', '/device'];
const DEVICE_COOKIE = 'ba_dev';

// Each browser gets its own random id (kept for a year) so the admin can limit how many devices a student uses.
export async function proxy(request) {
  let newDevice = null;
  if (!/^[A-Za-z0-9-]{16,64}$/.test(request.cookies.get(DEVICE_COOKIE)?.value || '')) {
    newDevice = crypto.randomUUID();
    request.cookies.set(DEVICE_COOKIE, newDevice);
  }
  const res = await handle(request);
  if (newDevice) res.cookies.set(DEVICE_COOKIE, newDevice, { httpOnly: true, secure: request.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 400 });
  await shareLink(request, res);
  return res;
}

// A visit from a shared link (?ref=CODE and/or ?utm_source=...): remember the code for 30 days
// (saved with the new account or visitor question) and count the visit. No names, no addresses.
const REF_COOKIE = 'ba_ref';
async function shareLink(request, res) {
  const q = request.nextUrl.searchParams;
  const ref = String(q.get('ref') || '').toUpperCase();
  const src = String(q.get('utm_source') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  const camp = String(q.get('utm_campaign') || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 60);
  const okRef = /^[A-Z0-9]{3,16}$/.test(ref) ? ref : null;
  if (!okRef && !src) return;
  if (request.method !== 'GET' || request.nextUrl.pathname.startsWith('/api/')) return;
  if (okRef) res.cookies.set(REF_COOKIE, okRef, { httpOnly: true, secure: request.nextUrl.protocol === 'https:', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/rest/v1/link_visits`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ ref_code: okRef, utm_source: src || null, utm_campaign: camp || null, path: request.nextUrl.pathname.slice(0, 120) }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {}
}

async function handle(request) {
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const { data: { user } } = await sb.auth.getUser();
  const path = request.nextUrl.pathname;

  // Full ban: a banned student (or a suspended team member) sees only the "account stopped" page, on every page of the site
  // (skipped for the quiet page fetches Next makes ahead of a tap; the real page view still checks)
  const prefetch = request.headers.get('next-router-prefetch') === '1' || request.headers.get('purpose') === 'prefetch';
  if (user && !prefetch && path !== '/blocked' && !path.startsWith('/auth/')) {
    const { data: me } = await sb.from('profiles').select('blocked, role').eq('id', user.id).maybeSingle();
    if (me?.blocked) {
      const url = request.nextUrl.clone();
      url.pathname = '/blocked';
      url.search = '';
      if (path.startsWith('/api/')) return new NextResponse('Not found', { status: 404 });
      return NextResponse.redirect(url);
    }
    // the admin assistant: a part the admin switched off is closed (the menu hides it too)
    // money and the admin's own settings never open for the admin team
    if (me?.role === 'manager' && mgrNever(path)) {
      const url = request.nextUrl.clone();
      url.pathname = '/staff';
      url.search = '?closed=2';
      return NextResponse.redirect(url);
    }
    const key = me?.role === 'manager' && (path.startsWith('/staff') || path.startsWith('/sales')) ? mgrKeyOf(path) : null;
    if (key) {
      const { data: mp } = await sb.from('manager_perms').select('perms').eq('staff_id', user.id).maybeSingle();
      if (!mgrOn(mp?.perms, key)) {
        const url = request.nextUrl.clone();
        url.pathname = '/staff';
        url.search = '?closed=1';
        return NextResponse.redirect(url);
      }
    }
  }

  // The teacher area answers "not found" to anyone who is not signed in.
  // (The role itself is checked again on the server in app/staff/layout.js.)
  if ((path.startsWith('/staff') || path.startsWith('/sales')) && !user) {
    return NextResponse.rewrite(new URL('/not-found-page', request.url), { status: 404 });
  }
  if (!user && STUDENT_AREAS.some((p) => path === p || path.startsWith(p + '/'))) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|api/paymob|api/keepalive|pdfjs/|logo.svg|mark.svg|logo-avatar.png|logo-word.png|boudy-avatar.png|favicon.ico|sw.js|manifest.webmanifest|icons/|sounds/|apple-touch-icon.png).*)'],
};
