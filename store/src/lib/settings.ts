import { eq, inArray } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { getCurrentAdmin } from './auth';
import { fullHome, type HomeSettings } from './home';
import {
  CHECKOUT_KEY,
  fullCheckout,
  fullProductPage,
  fullStore,
  fullReports,
  PRODUCT_PAGE_KEY,
  REPORTS_KEY,
  STORE_KEY,
  type CheckoutSettings,
  type ProductPageSettings,
  type ReportSettings,
  type StoreInfo,
} from './store-settings';

export const HOME_KEY = 'home';
/** Unpublished changes of the home page editor, shown only in its preview. */
export const HOME_DRAFT_KEY = 'home:draft';

/** Request header that the proxy sets on the pages of the editor's preview (`?preview=live` or `?preview=draft`). */
export const PREVIEW_HEADER = 'x-store-preview';

/**
 * Whether this page is shown in the home page editor's preview: 'draft' (the unpublished changes, for a signed-in
 * admin only), 'live', or null for customers. Previews send no pixel events and do not follow links.
 */
export const getStorePreview = cache(async (): Promise<'draft' | 'live' | null> => {
  const mode = (await headers()).get(PREVIEW_HEADER);
  if (mode === 'draft') return (await getCurrentAdmin()) ? 'draft' : 'live';
  return mode === 'live' ? 'live' : null;
});

/** Settings of the home page and of the announcement bar: the published ones, or the draft in the editor's preview. */
export const getHomeSettings = cache(async (): Promise<HomeSettings> => {
  const draft = (await getStorePreview()) === 'draft';
  const db = await getDb();
  const rows = await db
    .select()
    .from(settings)
    .where(inArray(settings.key, draft ? [HOME_DRAFT_KEY, HOME_KEY] : [HOME_KEY]));
  const row = (draft ? rows.find((r) => r.key === HOME_DRAFT_KEY) : undefined) ?? rows.find((r) => r.key === HOME_KEY);
  return fullHome(row?.value);
});

/* ───────────────────────── Settings of «الإعدادات» ───────────────────────── */

export {
  CHECKOUT_KEY,
  PRODUCT_PAGE_KEY,
  STORE_KEY,
  type CheckoutSettings,
  type CityInput,
  type ProductPageSettings,
  type StoreInfo,
} from './store-settings';

/** A saved settings value, undefined if it was never saved. */
async function readSetting(key: string): Promise<unknown> {
  const db = await getDb();
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).limit(1);
  return row?.value;
}

/** Name, logo, color and contact details of the store («معلومات المتجر»). */
export const getStoreInfo = cache(async (): Promise<StoreInfo> => fullStore(await readSetting(STORE_KEY)));

/** Settings of every product page («صفحة المنتج»). */
export const getProductPageSettings = cache(async (): Promise<ProductPageSettings> => fullProductPage(await readSetting(PRODUCT_PAGE_KEY)));

/** Settings of the order form and of the protection against duplicate and refused orders («استمارة الطلب»). */
export const getCheckoutSettings = cache(async (): Promise<CheckoutSettings> => fullCheckout(await readSetting(CHECKOUT_KEY)));

/** Currency of the amounts of the home page and the analytics («عملة التقارير»). */
export const getReportSettings = cache(async (): Promise<ReportSettings> => fullReports(await readSetting(REPORTS_KEY)));

/** Whether customers type their city instead of choosing it in a list. */
export const citiesTyped = async () => (await getCheckoutSettings()).cityInput === 'typed';

export async function saveSetting(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}
