import { and, asc, eq, inArray } from 'drizzle-orm';
import { cache } from 'react';
import { getDb } from '@/db';
import { cities, productMarkets, productPrices, products, type ContentLocale, type Market, type Product, type ProductPage } from '@/db/schema';
import { shownLocale } from '@/i18n';
import { getCurrentMarket } from './markets';
import { bumpPriceFor, getMarketPricing } from './pricing';
import { citiesTyped } from './settings';
import { fullPage, shownReviews } from './product-page';

/**
 * Ids of the products their owner hid in this country. A product with no row here is sold in every country,
 * so a store that never used the setting behaves as before. Cached per request: every catalog read needs it.
 */
const hiddenInMarket = cache(async (marketId: number): Promise<Set<number>> => {
  const db = await getDb();
  const rows = await db
    .select({ productId: productMarkets.productId })
    .from(productMarkets)
    .where(and(eq(productMarkets.marketId, marketId), eq(productMarkets.hidden, true)));
  return new Set(rows.map((row) => row.productId));
});

/** Whether this product is one its owner hid in this country, so it cannot be shown nor ordered there. */
export async function isHiddenInMarket(marketId: number, productId: number): Promise<boolean> {
  return (await hiddenInMarket(marketId)).has(productId);
}

/** Active products sold in the visitor's country, with their price there. */
export async function getStorefrontProducts(market: Market) {
  const db = await getDb();
  const hidden = await hiddenInMarket(market.id);
  const all = await db
    .select()
    .from(products)
    .where(eq(products.active, true))
    .orderBy(asc(products.sortOrder), asc(products.id));
  const rows = all.filter((product) => !hidden.has(product.id));
  const overrides = rows.length
    ? await db
        .select()
        .from(productPrices)
        .where(and(eq(productPrices.marketId, market.id), inArray(productPrices.productId, rows.map((r) => r.id))))
    : [];
  const byProduct = new Map(overrides.map((o) => [o.productId, o]));
  return rows.map((product) => ({ product, pricing: getMarketPricing(product, market, byProduct.get(product.id) ?? null) }));
}

/** Products to suggest on a product's page: the chosen ones in their order, else the store's first other products. */
export async function getRelatedProducts(market: Market, current: number, chosen: number[], max = 4) {
  const others = (await getStorefrontProducts(market)).filter((item) => item.product.id !== current);
  if (chosen.length === 0) return others.slice(0, max);
  return chosen.flatMap((id) => others.filter((item) => item.product.id === id));
}

/**
 * The "add to your order" product of a page with its price in the market, or null when it cannot be sold now
 * (none chosen, hidden from the store, sold out, or the page's own product).
 */
export async function getBumpOffer(market: Market, current: number, bump: ProductPage['bump']) {
  if (!bump.product || bump.product === current) return null;
  if ((await hiddenInMarket(market.id)).has(bump.product)) return null;
  const db = await getDb();
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, bump.product), eq(products.active, true)))
    .limit(1);
  if (!product || (product.trackStock && product.stock <= 0)) return null;
  const [override] = await db
    .select()
    .from(productPrices)
    .where(and(eq(productPrices.productId, product.id), eq(productPrices.marketId, market.id)))
    .limit(1);
  const pricing = getMarketPricing(product, market, override ?? null);
  return { product, price: bumpPriceFor(pricing, bump.discount, market), usualPrice: pricing.price };
}

/**
 * The thank-you page offer of an order: the products chosen on the page of its main product, with their price in
 * the order's market, in the chosen order. `added`: already in the order. Products that cannot be sold now
 * (hidden, deleted, sold out) are left out, unless they are already in the order.
 */
export async function getUpsellOffers(market: Market, main: Product, inOrder: number[]) {
  const { upsell } = fullPage(main.page);
  const hidden = await hiddenInMarket(market.id);
  // A product already in the order stays listed even if it is hidden in this country: the customer bought it.
  const ids = [...new Set(upsell.products)].filter((id) => id !== main.id && (!hidden.has(id) || inOrder.includes(id)));
  if (ids.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select()
    .from(products)
    .where(and(inArray(products.id, ids), eq(products.active, true)));
  const overrides = rows.length
    ? await db
        .select()
        .from(productPrices)
        .where(and(eq(productPrices.marketId, market.id), inArray(productPrices.productId, rows.map((r) => r.id))))
    : [];
  return ids.flatMap((id) => {
    const product = rows.find((row) => row.id === id);
    const added = inOrder.includes(id);
    if (!product || (!added && product.trackStock && product.stock <= 0)) return [];
    const pricing = getMarketPricing(product, market, overrides.find((o) => o.productId === id) ?? null);
    return [{ product, price: bumpPriceFor(pricing, upsell.discount, market), usualPrice: pricing.price, added }];
  });
}

/** Average and number of the reviews shown on a product's page in this language. None when its reviews are hidden. */
export function reviewStats(product: Product, content: ContentLocale): { average: number; count: number } {
  const locale = shownLocale(product.name, content);
  const page = fullPage(product.page);
  const ratings = page.layout.hidden.includes('reviews') ? [] : shownReviews(page.reviews, locale).map((review) => review.rating);
  return { average: ratings.reduce((sum, rating) => sum + rating, 0) / (ratings.length || 1), count: ratings.length };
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
  if (!product || (await hiddenInMarket(market.id)).has(product.id)) return null;
  const [override] = await db
    .select()
    .from(productPrices)
    .where(and(eq(productPrices.productId, product.id), eq(productPrices.marketId, market.id)))
    .limit(1);
  // The customer types the city (and pays the country's fee), or chooses it in the country's list.
  const cityRows = (await citiesTyped())
    ? []
    : await db
        .select()
        .from(cities)
        .where(and(eq(cities.marketId, market.id), eq(cities.active, true)))
        .orderBy(asc(cities.sortOrder), asc(cities.id));
  return { product, market, pricing: getMarketPricing(product, market, override ?? null), cities: cityRows };
});
