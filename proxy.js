import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const STUDENT_AREAS = ['/dashboard', '/universities', '/subjects', '/lesson', '/ask', '/account', '/pay', '/watch'];

export async function proxy(request) {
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
  if (user && path !== '/blocked' && !path.startsWith('/auth/')) {
    const { data: me } = await sb.from('profiles').select('blocked').eq('id', user.id).maybeSingle();
    if (me?.blocked) {
      const url = request.nextUrl.clone();
      url.pathname = '/blocked';
      url.search = '';
      if (path.startsWith('/api/')) return new NextResponse('Not found', { status: 404 });
      return NextResponse.redirect(url);
    }
  }

  // The teacher area answers "not found" to anyone who is not signed in.
  // (The role itself is checked again on the server in app/staff/layout.js.)
  if (path.startsWith('/staff') && !user) {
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
  matcher: ['/((?!_next/static|_next/image|api/paymob|api/keepalive|logo.svg|mark.svg|logo-avatar.png|logo-word.png|boudy-avatar.png|favicon.ico|sw.js|manifest.webmanifest|icons/|apple-touch-icon.png).*)'],
};
