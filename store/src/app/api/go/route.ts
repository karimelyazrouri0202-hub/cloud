import { eq } from 'drizzle-orm';
import type { NextRequest } from 'next/server';
import { getDb } from '@/db';
import { markets } from '@/db/schema';
import { isLocale, matchLocale, type Locale } from '@/i18n/config';
import { primaryRedirectHost, requestHost } from '@/lib/domains';
import { marketLocales } from '@/lib/markets';

/**
 * Links without a language ("/", "/p/watch?m=SN") arrive here from the proxy, with the original
 * path in `x-store-path`. The visitor is sent to the language of their country:
 *   ?m=XX market of the link → saved language → geo-IP market → browser language among the store's → default.
 */
export async function GET(request: NextRequest) {
  const raw = request.headers.get('x-store-path') ?? '/';
  const original = new URL(raw.startsWith('/') && !raw.startsWith('//') ? raw : '/', request.nextUrl.origin);

  const db = await getDb();
  const active = await db.select({ country: markets.country, language: markets.language }).from(markets).where(eq(markets.active, true));
  const languageOf = (country: string | null | undefined): Locale | undefined => {
    const language = country ? active.find((m) => m.country === country.toUpperCase())?.language : undefined;
    return isLocale(language) ? language : undefined;
  };

  const saved = request.cookies.get('NEXT_LOCALE')?.value;
  const geo = request.headers.get('x-vercel-ip-country') || request.headers.get('cf-ipcountry');
  const locale =
    languageOf(original.searchParams.get('m')) ??
    (isLocale(saved) ? saved : undefined) ??
    languageOf(geo) ??
    matchLocale(request.headers.get('accept-language'), marketLocales(active));

  // A relative address: on a server of your own, request.nextUrl names the server itself (http://localhost:3000)
  // instead of the store's domain. Another address of the store goes straight to its primary domain («الدومين»).
  const primary = await primaryRedirectHost(await requestHost());
  const location = `${primary ? `https://${primary}` : ''}/${locale}${original.pathname === '/' ? '' : original.pathname}${original.search}`;
  return new Response(null, { status: 307, headers: { Location: location, 'Cache-Control': 'private, no-store' } });
}
