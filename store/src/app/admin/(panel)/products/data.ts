import { asc, desc } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, products, type ContentLocale, type Locale, type Product, type ProductOffer } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { dialects, isLocale, locales } from '@/i18n/config';
import { storeConfig } from '@/lib/config';
import { countryName, flag } from '@/lib/countries';
import { moneyInputValue } from '@/lib/money';
import { EMPTY_PAGE, fullPage } from '@/lib/product-page';
import type { OtherProduct } from './page-editor';
import type { MarketPriceRow, OfferTexts, ProductFormMarket, ProductFormValues } from './product-form';
import type { T } from '@/i18n/admin/translate';

/** Every market (active first), for the "price in each country" section of the product form. */
export async function loadFormMarkets(t: T): Promise<ProductFormMarket[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(markets)
    .orderBy(desc(markets.isDefault), desc(markets.active), asc(markets.sortOrder), asc(markets.id));
  return rows.map((m) => ({
    id: m.id,
    label: `${flag(m.country)} ${countryName(m.country, t.locale)} · ${m.currency}`,
    currency: m.currency,
    rate: m.rate,
    rounding: m.rounding,
    active: m.active,
    language: m.language,
    dialect: m.dialect,
  }));
}

/** The store's products except `current`, in the store's order: for "other products" and "add to your order". */
export async function loadOtherProducts(current?: number): Promise<OtherProduct[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      images: products.images,
      active: products.active,
      price: products.price,
      sku: products.sku,
      stock: products.stock,
      trackStock: products.trackStock,
    })
    .from(products)
    .orderBy(asc(products.sortOrder), asc(products.id));
  return rows
    .filter((row) => row.id !== current)
    .map((row) => ({
      id: row.id,
      name: tr(row.name, defaultLocale),
      image: row.images[0] ?? '',
      active: row.active,
      price: row.price,
      hasSku: !!row.sku?.trim(),
      soldOut: row.trackStock && row.stock <= 0,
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

const offerTexts = (offer?: ProductOffer): OfferTexts => ({
  badge: offer?.badge ?? '',
  title: offer?.title ?? {},
  note: offer?.note ?? {},
});

export const emptyProduct: ProductFormValues = {
  id: null,
  version: '',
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
  single: offerTexts(),
  offers: [],
  options: [],
  freeShipping: false,
  active: true,
  sortOrder: '0',
  prices: {},
  page: EMPTY_PAGE,
};

/** Database product → the strings the form edits (amounts in major units). */
export function toFormValues(
  product: Product,
  overrides: { marketId: number; price: number; comparePrice: number | null }[],
  costs: { marketId: number; cost: number }[],
  /** Markets the owner took this product out of: unticked in the form. */
  hiddenMarkets: number[],
  marketList: ProductFormMarket[],
  optionLocales: Locale[],
): ProductFormValues {
  const base = storeConfig.baseCurrency;
  const prices: ProductFormValues['prices'] = {};
  const emptyRow = (): MarketPriceRow => ({ price: '', comparePrice: '', cost: '', hidden: false });
  const rowOf = (marketId: number) => (prices[marketId] ??= emptyRow());
  for (const marketId of hiddenMarkets) if (marketList.some((m) => m.id === marketId)) rowOf(marketId).hidden = true;
  for (const o of overrides) {
    const market = marketList.find((m) => m.id === o.marketId);
    if (!market) continue;
    Object.assign(rowOf(o.marketId), {
      price: moneyInputValue(o.price, market.currency),
      comparePrice: moneyInputValue(o.comparePrice, market.currency),
    });
  }
  for (const c of costs) {
    const market = marketList.find((m) => m.id === c.marketId);
    if (market) rowOf(c.marketId).cost = moneyInputValue(c.cost, market.currency);
  }
  return {
    id: product.id,
    version: product.updatedAt.toISOString(),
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
    // One piece is always sold at the base price: its entry only has a badge and texts.
    single: offerTexts(product.offers.find((o) => o.qty === 1)),
    offers: product.offers
      .filter((o) => o.qty >= 2)
      .map((o) => ({ ...offerTexts(o), qty: String(o.qty), price: moneyInputValue(o.price, base) })),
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
      images: o.images ?? [],
    })),
    freeShipping: product.freeShipping,
    active: product.active,
    sortOrder: String(product.sortOrder),
    prices,
    page: fullPage(product.page),
  };
}
