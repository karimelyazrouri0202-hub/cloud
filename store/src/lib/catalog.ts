import { and, asc, eq, inArray } from 'drizzle-orm';
import { cache } from 'react';
import { getDb } from '@/db';
import { cities, productPrices, products, type Market } from '@/db/schema';
import { getCurrentMarket } from './markets';
import { getMarketPricing } from './pricing';

/** Active products with their price in the visitor's market. */
export async function getStorefrontProducts(market: Market) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(products)
    .where(eq(products.active, true))
    .orderBy(asc(products.sortOrder), asc(products.id));
  const overrides = rows.length
    ? await db
        .select()
        .from(productPrices)
        .where(and(eq(productPrices.marketId, market.id), inArray(productPrices.productId, rows.map((r) => r.id))))
    : [];
  const byProduct = new Map(overrides.map((o) => [o.productId, o]));
  return rows.map((product) => ({ product, pricing: getMarketPricing(product, market, byProduct.get(product.id) ?? null) }));
}

/** Everything the product landing page needs. Cached per request (used by the page and its metadata). */
export const getProductPage = cache(async (slug: string) => {
  const db = await getDb();
  const market = await getCurrentMarket();
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.slug, slug), eq(products.active, true)))
    .limit(1);
  if (!product) return null;
  const [override] = await db
    .select()
    .from(productPrices)
    .where(and(eq(productPrices.productId, product.id), eq(productPrices.marketId, market.id)))
    .limit(1);
  const cityRows = await db
    .select()
    .from(cities)
    .where(and(eq(cities.marketId, market.id), eq(cities.active, true)))
    .orderBy(asc(cities.sortOrder), asc(cities.id));
  return { product, market, pricing: getMarketPricing(product, market, override ?? null), cities: cityRows };
});
