import { asc, desc } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, type Product } from '@/db/schema';
import { locales } from '@/i18n/config';
import { storeConfig } from '@/lib/config';
import { countryName, flag } from '@/lib/countries';
import { moneyInputValue } from '@/lib/money';
import type { ProductFormMarket, ProductFormValues } from './product-form';

/** Every market (active first), for the "price in each country" section of the product form. */
export async function loadFormMarkets(): Promise<ProductFormMarket[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(markets)
    .orderBy(desc(markets.isDefault), desc(markets.active), asc(markets.sortOrder), asc(markets.id));
  return rows.map((m) => ({
    id: m.id,
    label: `${flag(m.country)} ${countryName(m.country)} · ${m.currency}`,
    currency: m.currency,
    rate: m.rate,
    rounding: m.rounding,
    active: m.active,
  }));
}

export const emptyProduct: ProductFormValues = {
  id: null,
  slug: '',
  name: {},
  description: {},
  price: '',
  comparePrice: '',
  cost: '',
  stock: '0',
  trackStock: true,
  images: [],
  offers: [],
  options: [],
  freeShipping: false,
  active: true,
  sortOrder: '0',
  prices: {},
};

/** Database product → the strings the form edits (amounts in major units). */
export function toFormValues(
  product: Product,
  overrides: { marketId: number; price: number; comparePrice: number | null }[],
  marketList: ProductFormMarket[],
): ProductFormValues {
  const base = storeConfig.baseCurrency;
  const prices: ProductFormValues['prices'] = {};
  for (const o of overrides) {
    const market = marketList.find((m) => m.id === o.marketId);
    if (!market) continue;
    prices[o.marketId] = {
      price: moneyInputValue(o.price, market.currency),
      comparePrice: moneyInputValue(o.comparePrice, market.currency),
    };
  }
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    description: product.description,
    price: moneyInputValue(product.price, base),
    comparePrice: moneyInputValue(product.comparePrice, base),
    cost: product.cost ? moneyInputValue(product.cost, base) : '',
    stock: String(product.stock),
    trackStock: product.trackStock,
    images: product.images,
    // One piece is always sold at the base price, so a stored "1 piece" offer is not shown as an offer.
    offers: product.offers
      .filter((o) => o.qty >= 2)
      .map((o) => ({ qty: String(o.qty), price: moneyInputValue(o.price, base), badge: o.badge ?? '' })),
    options: product.options.map((o) => ({
      name: o.name,
      values: o.values
        .map((v) =>
          locales
            .map((l) => v[l] ?? '')
            .join(' | ')
            .replace(/(\s\|\s*)+$/, ''),
        )
        .join('\n'),
    })),
    freeShipping: product.freeShipping,
    active: product.active,
    sortOrder: String(product.sortOrder),
    prices,
  };
}
