import { NextResponse, type NextRequest } from 'next/server';
import { COMPANY_HOSTS } from './lib/company';

/**
 * unicorntechlabs.online shows the company site; every other host (collectflow.unicorntechlabs.online,
 * the vercel.app address, localhost) shows CollectFlow as before.
 */
export function middleware(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0].toLowerCase();
  if (!COMPANY_HOSTS.includes(host)) return NextResponse.next();

  const { pathname } = req.nextUrl;
  if (pathname === '/') return NextResponse.rewrite(new URL('/company', req.url));
  if (pathname === '/company' || pathname === '/privacy' || pathname === '/terms') return NextResponse.next();

  // Product pages (login, dashboard, status links...) live on the product's own subdomain.
  const target = new URL(req.nextUrl.pathname + req.nextUrl.search, 'https://collectflow.unicorntechlabs.online');
  return NextResponse.redirect(target, 308);
}

export const config = {
  // Skip Next.js internals, the API proxy and static files.
  matcher: ['/((?!_next/|api/|favicon.ico|.*\\.[a-z0-9]+$).*)'],
};
