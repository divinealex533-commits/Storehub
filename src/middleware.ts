import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

/** The site's own domain(s). Any other host is a seller's custom domain. */
function isMainHost(host: string) {
  const main = (process.env.MAIN_DOMAIN ?? '').toLowerCase().replace(/^www\./, '');
  if (!main) return true; // custom domains only work once MAIN_DOMAIN is set
  return (
    host === main ||
    host === `www.${main}` ||
    host.endsWith('.vercel.app') ||
    host === 'localhost' ||
    host === '127.0.0.1'
  );
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const host = (req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(':')[0]!.toLowerCase();

  // A seller's own domain: show their store at the root of the domain.
  if (!isMainHost(host)) {
    if (pathname.startsWith('/api/')) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = `/s/_d_${host.replace(/^www\./, '')}${pathname === '/' ? '' : pathname}`;
    return NextResponse.rewrite(url);
  }

  const session = await verifySession(req.cookies.get(SESSION_COOKIE)?.value);
  const home = session?.role === 'ADMIN' ? '/admin' : session?.role === 'RESELLER' ? '/reseller' : '/dashboard';

  if ((pathname.startsWith('/dashboard') || pathname.startsWith('/admin') || pathname.startsWith('/reseller')) && !session) {
    const url = new URL('/login', req.url);
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }
  if (pathname.startsWith('/admin') && session?.role !== 'ADMIN') {
    return NextResponse.redirect(new URL('/dashboard', req.url));
  }
  if (pathname.startsWith('/dashboard') && session && session.role !== 'USER') {
    return NextResponse.redirect(new URL(home, req.url));
  }
  if (pathname.startsWith('/reseller') && session && session.role !== 'RESELLER') {
    return NextResponse.redirect(new URL(home, req.url));
  }
  if ((pathname === '/login' || pathname === '/signup') && session) {
    return NextResponse.redirect(new URL(home, req.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next.js internals and static files
  matcher: ['/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|manifest.webmanifest|sw.js|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)'],
};
