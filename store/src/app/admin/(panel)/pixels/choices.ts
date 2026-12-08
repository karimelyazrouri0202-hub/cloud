import { asc, desc } from 'drizzle-orm';
import { getDb } from '@/db';
import { markets, products } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { countryName, flag } from '@/lib/countries';
import type { Choice } from './pixel-form';

/** The store's countries and products for the pixel form, and product names for the table. */
export async function pixelChoices() {
  const db = await getDb();
  const [marketRows, productRows] = await Promise.all([
    db
      .select({ country: markets.country, active: markets.active })
      .from(markets)
      .orderBy(desc(markets.isDefault), desc(markets.active), asc(markets.sortOrder), asc(markets.id)),
    db
      .select({ id: products.id, name: products.name, active: products.active })
      .from(products)
      .orderBy(desc(products.active), asc(products.sortOrder), asc(products.id)),
  ]);
  const countries: Choice[] = marketRows.map((m) => ({
    value: m.country,
    label: `${flag(m.country)} ${countryName(m.country)}${m.active ? '' : ' (موقوفة)'}`,
  }));
  const productChoices: Choice[] = productRows.map((p) => ({
    value: String(p.id),
    label: `${tr(p.name, defaultLocale)}${p.active ? '' : ' (موقوف)'}`,
  }));
  return {
    countries,
    products: productChoices,
    productName: new Map(productRows.map((p) => [p.id, tr(p.name, defaultLocale)])),
  };
}
