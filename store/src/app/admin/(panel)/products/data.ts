import { asc, desc } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, type ContentLocale, type Locale, type Product } from '@/db/schema';
import { dialects, isLocale, locales } from '@/i18n/config';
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
    language: m.language,
    dialect: m.dialect,
  }));
}

/**
 * Languages of the product texts in the form: Arabic, English and French, the languages and Arabic
 * dialects of the active countries, and any language the product already has a text in.
 * Order: Arabic, its dialects, then the other languages.
 */
export function textLocalesFor(marketList: ProductFormMarket[], product?: Product | null): ContentLocale[] {
  const used = new Set<string>(['ar', 'en', 'fr']);
  for (const m of marketList) {
    if (!m.active) continue;
    used.add(m.language);
    if (m.dialect) used.add(m.dialect);
  }
  if (product) {
    const texts = [product.name, product.description, ...product.options.flatMap((o) => [o.name, ...o.values])];
    for (const text of texts) for (const [code, value] of Object.entries(text)) if (value?.trim()) used.add(code);
  }
  const ordered: ContentLocale[] = ['ar', ...dialects, ...locales.filter((l) => l !== 'ar')];
  return ordered.filter((code) => used.has(code));
}

/** Columns of the option values ("أسود | Black | Noir"): the languages of the form, without dialects. */
export function optionLocalesFor(textLocales: ContentLocale[]): Locale[] {
  return textLocales.filter(isLocale);
}

export const emptyProduct: ProductFormValues = {
  id: null,
  slug: '',
  sku: '',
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
  optionLocales: Locale[],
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
    sku: product.sku ?? '',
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
          optionLocales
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
