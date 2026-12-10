import { eq, inArray } from 'drizzle-orm';
import { headers } from 'next/headers';
import { cache } from 'react';
import { getDb } from '@/db';
import { settings } from '@/db/schema';
import { getCurrentAdmin } from './auth';
import { fullHome, type HomeSettings } from './home';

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

/* ───────────────────────── Order form ───────────────────────── */

export const CHECKOUT_KEY = 'checkout';

/**
 * How the customer gives the city in the order form. 'typed': they type it, and the country's delivery fee applies
 * (one fee per country). 'list': they choose one of the country's cities (a fee per city); countries without a city
 * list still let them type it.
 */
export type CityInput = 'typed' | 'list';
export type CheckoutSettings = { cityInput: CityInput };

export const getCheckoutSettings = cache(async (): Promise<CheckoutSettings> => {
  const db = await getDb();
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, CHECKOUT_KEY)).limit(1);
  const value = row?.value as Partial<CheckoutSettings> | undefined;
  return { cityInput: value?.cityInput === 'list' ? 'list' : 'typed' };
});

/** Whether customers type their city instead of choosing it in a list. */
export const citiesTyped = async () => (await getCheckoutSettings()).cityInput === 'typed';

export async function saveSetting(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}
