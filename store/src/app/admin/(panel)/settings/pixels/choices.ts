import { asc, desc } from 'drizzle-orm';
import type { Choice } from '@/components/admin/choice-list';
import { getDb } from '@/db';
import { products } from '@/db/schema';
import { defaultLocale, tr } from '@/i18n';
import { countryChoices } from '../../choices';
import { getT } from '@/i18n/admin/server';

/** The store's countries and products for the pixel form, and product names for the table. */
export async function pixelChoices() {
  const t = await getT();
  const db = await getDb();
  const [countries, productRows] = await Promise.all([
    countryChoices(),
    db
      .select({ id: products.id, name: products.name, active: products.active })
      .from(products)
      .orderBy(desc(products.active), asc(products.sortOrder), asc(products.id)),
  ]);
  const productChoices: Choice[] = productRows.map((p) => ({
    value: String(p.id),
    label: `${tr(p.name, defaultLocale)}${p.active ? '' : t(' (موقوف)')}`,
  }));
  return {
    countries,
    products: productChoices,
    productName: new Map(productRows.map((p) => [p.id, tr(p.name, defaultLocale)])),
  };
}
