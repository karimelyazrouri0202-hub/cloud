import { isDeepStrictEqual } from 'node:util';
import { asc, count, eq, getTableName, max, notInArray, sql } from 'drizzle-orm';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';
import type { DB } from './index';
import * as s from './schema';

/** What makes the store, each table after the ones it refers to. Orders, customers, visitors and sign-ins stay behind. */
const TABLES: PgTable[] = [
  s.admins,
  s.markets,
  s.cities,
  s.products,
  s.productPrices,
  s.productCosts,
  s.media,
  s.blacklist,
  s.pixels,
  s.integrations,
  s.settings,
];

/** Settings that each copy of the store keeps for itself: its id and its domains (lib/domains.ts), the key of its visitor counter (lib/visits.ts), its Telegram bot (lib/telegram.ts). */
const OWN_SETTINGS = ['domains', 'visits:salt', 'telegram', 'telegram:error'];

export type StoreContent = { countries: number; cities: number; products: number; images: number; accounts: number; orders: number };

/** How much a store contains. */
export async function storeContent(db: DB): Promise<StoreContent> {
  const total = async (table: PgTable) => (await db.select({ n: count() }).from(table))[0].n;
  return {
    countries: await total(s.markets),
    cities: await total(s.cities),
    products: await total(s.products),
    images: await total(s.media),
    accounts: await total(s.admins),
    orders: await total(s.orders),
  };
}

/** Every row of a table except the settings that stay behind, always in the same order. Not for `media`: its files would fill the memory. */
async function rowsOf(db: DB, table: PgTable): Promise<Record<string, unknown>[]> {
  const { columns, primaryKeys } = getTableConfig(table);
  const keys = primaryKeys[0]?.columns ?? columns.filter((column) => column.primary);
  return db
    .select()
    .from(table)
    .where(table === s.settings ? notInArray(s.settings.key, OWN_SETTINGS) : undefined)
    .orderBy(...keys.map((key) => asc(key)));
}

/** A short text that is the same on both sides only when all the files are the same. */
async function filesMark(db: DB): Promise<string | null> {
  const [row] = await db.select({ mark: sql<string | null>`md5(string_agg(${s.media.id} || md5(${s.media.data}), ',' order by ${s.media.id}))` }).from(s.media);
  return row.mark;
}

/**
 * Replaces the store in `to` by the one in `from` (same tables on both sides). All or nothing: after an error, `to` is as
 * it was before. Refuses when `to` has orders: they would be deleted with its products.
 */
export async function copyStore(from: DB, to: DB): Promise<void> {
  await to.transaction(async (tx) => {
    const online = tx as unknown as DB;
    // No customer can order between this check and the end.
    await online.execute(sql`lock table ${s.orders} in access exclusive mode`);
    if ((await online.select({ n: count() }).from(s.orders))[0].n > 0) throw new Error('This store has orders: nothing was copied.');

    const emptied = TABLES.filter((table) => table !== s.settings).map((table) => sql`${table}`);
    await online.execute(sql`truncate table ${sql.join(emptied, sql`, `)} restart identity cascade`);
    await online.delete(s.settings).where(notInArray(s.settings.key, OWN_SETTINGS));

    for (const table of TABLES) {
      if (table === s.media) {
        const files = await from.select({ id: s.media.id }).from(s.media).orderBy(asc(s.media.id));
        for (const { id } of files) await online.insert(s.media).values(await from.select().from(s.media).where(eq(s.media.id, id)));
        if ((await filesMark(online)) !== (await filesMark(from))) throw new Error('The images did not arrive intact.');
      } else {
        const rows = await rowsOf(from, table);
        for (let i = 0; i < rows.length; i += 100) await online.insert(table).values(rows.slice(i, i + 100));
        if (!isDeepStrictEqual(await rowsOf(online, table), rows)) throw new Error(`The table "${getTableName(table)}" did not arrive intact.`);
      }
      // The rows kept their numbers (an image is /media/12 in the pages): new rows continue after the last one.
      if (getTableConfig(table).columns.some((column) => column.name === 'id')) {
        await online.execute(sql`select setval(pg_get_serial_sequence(${getTableName(table)}, 'id'), coalesce(max(id), 1), count(*) > 0) from ${table}`);
      }
    }

    // The numbers of the orders go on after the ones of `from`: the Google Sheet and the delivery platforms may have them.
    const [{ last }] = await from.select({ last: max(s.orders.id) }).from(s.orders);
    if (last) await online.execute(sql`select setval(pg_get_serial_sequence(${getTableName(s.orders)}, 'id'), ${last}::int)`);
  });
}
