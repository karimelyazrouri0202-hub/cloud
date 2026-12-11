import { getT } from '@/i18n/admin/server';
import { asc, desc } from 'drizzle-orm';
import type { Choice } from '@/components/admin/choice-list';
import { getDb } from '@/db';
import { markets } from '@/db/schema';
import { countryName, flag } from '@/lib/countries';

/** The store's countries for "works in these countries" lists, active ones first. */
export async function countryChoices(): Promise<Choice[]> {
  const t = await getT();
  const db = await getDb();
  const rows = await db
    .select({ country: markets.country, active: markets.active })
    .from(markets)
    .orderBy(desc(markets.isDefault), desc(markets.active), asc(markets.sortOrder), asc(markets.id));
  return rows.map((m) => ({
    value: m.country,
    label: `${flag(m.country)} ${countryName(m.country, t.locale)}${m.active ? '' : t(' (موقوفة)')}`,
  }));
}
