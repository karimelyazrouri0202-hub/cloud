import { NextResponse, type NextRequest } from 'next/server';
import { isLocale } from '@/i18n/config';

const LOCALE_COOKIE = 'NEXT_LOCALE';
const MARKET_COOKIE = 'market';
const YEAR = 60 * 60 * 24 * 365;

/**
 * Storefront routing:
 *  - "/" and paths without a language → /api/go, which redirects to the language of the visitor's
 *    country (its market), e.g. /p/watch?m=SN → /fr/p/watch?m=SN.
 *  - "?m=MA" on any page → remember the delivery country (market) in a cookie. Use it in ad links.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const first = pathname.split('/')[1];

  if (!isLocale(first)) {
    // Markets live in the database, so the language is chosen in a route handler, not here.
    const headers = new Headers(request.headers);
    headers.set('x-store-path', `${pathname}${request.nextUrl.search}`);
    return NextResponse.rewrite(new URL('/api/go', request.url), { request: { headers } });
  }

  const market = searchParams.get('m')?.toUpperCase();
  const setMarket = !!market && /^[A-Z]{2}$/.test(market);
  const setLocale = request.cookies.get(LOCALE_COOKIE)?.value !== first;

  // Update the request cookies too, so the page rendered for this request already sees the new values.
  if (setMarket) request.cookies.set(MARKET_COOKIE, market);
  if (setLocale) request.cookies.set(LOCALE_COOKIE, first);
  const response = setMarket || setLocale ? NextResponse.next({ request: { headers: request.headers } }) : NextResponse.next();
  if (setMarket) response.cookies.set(MARKET_COOKIE, market, { path: '/', maxAge: YEAR / 2, sameSite: 'lax' });
  if (setLocale) response.cookies.set(LOCALE_COOKIE, first, { path: '/', maxAge: YEAR, sameSite: 'lax' });
  return response;
}

export const config = {
  // Everything except the admin panel, APIs, uploaded media, Next internals and files with an extension.
  matcher: ['/((?!api|admin|media|_next|.*\\..*).*)'],
};
