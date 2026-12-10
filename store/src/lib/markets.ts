import { asc, desc, eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@/db';
import { markets, type Market } from '@/db/schema';
import { baseLocale, defaultLocale, getMessages, isDialect, locales, type ContentLocale, type Locale } from '@/i18n';
import { getRequestInfo } from './request';

export const MARKET_COOKIE = 'market';

/** Active markets, default first. Cached for the duration of one request. */
export const getActiveMarkets = cache(async (): Promise<Market[]> => {
  const db = await getDb();
  return db
    .select()
    .from(markets)
    .where(eq(markets.active, true))
    .orderBy(desc(markets.isDefault), asc(markets.sortOrder), asc(markets.id));
});

/**
 * Storefront languages: those of the active markets, in the order of `locales`. A language no active country
 * uses is left out of the language menu and the search-engine links, but its pages still open by link.
 */
export function marketLocales(list: Pick<Market, 'language'>[]): Locale[] {
  const used = new Set<string>(list.map((m) => m.language));
  const found = locales.filter((l) => used.has(l));
  return found.length > 0 ? found : [defaultLocale];
}

export const getStoreLocales = cache(async (): Promise<Locale[]> => marketLocales(await getActiveMarkets()));

/**
 * The visitor's market: chosen country (cookie, set by ?m=XX links) → geo-IP country → default market.
 */
export const getCurrentMarket = cache(async (): Promise<Market> => {
  const list = await getActiveMarkets();
  if (list.length === 0) throw new Error('No active market. Activate one in the admin panel (Markets).');
  const chosen = (await cookies()).get(MARKET_COOKIE)?.value?.toUpperCase();
  const { country } = await getRequestInfo();
  return (
    list.find((m) => m.country === chosen) ??
    list.find((m) => m.country === country) ??
    list.find((m) => m.isDefault) ??
    list[0]
  );
});

/**
 * Text variant of a page: the market's Arabic dialect on Arabic pages (/ar seen from Morocco → ar-MA),
 * the language of the URL everywhere else.
 */
export function contentLocaleFor(locale: Locale, market: Pick<Market, 'dialect'> | null | undefined): ContentLocale {
  const dialect = market?.dialect;
  return isDialect(dialect) && baseLocale(dialect) === locale ? dialect : locale;
}

/** The visitor's market and the storefront texts for them: language of the URL, dialect of their country. */
export const getStoreText = cache(async (locale: Locale) => {
  const market = await getCurrentMarket();
  const content = contentLocaleFor(locale, market);
  return { market, content, t: getMessages(content) };
});
