import { asc, desc, eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@/db';
import { markets, type Market } from '@/db/schema';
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
