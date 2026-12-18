/**
 * Copies the store of this computer to its online database, before it opens: countries, cities and delivery prices,
 * products, images, home page, settings, order links and team accounts. The orders and the visitors stay here.
 *
 *   npm run db:copy    (npm.cmd in PowerShell)
 *
 * It asks for the address that Supabase gives ("Connect", then "Transaction pooler"), without changing anything in it, then
 * for the password, which is not shown and not saved anywhere. The address can also be written after the command.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createPool } from '../src/db/connection';
import { loadEnv } from './env';
import { ask, connectionProblem, onlineAddress, Stop } from './online';

/** Names, sizes and dates of the files of a folder: changes when one of them does. */
function listing(folder: string): string {
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile())
    .map((file) => {
      const name = path.join(file.parentPath, file.name);
      const { size, mtimeMs } = fs.statSync(name);
      return `${name} ${size} ${mtimeMs}`;
    })
    .sort()
    .join('\n');
}

/** Opens a copy of this computer's database, so that the store can stay open and nothing changes in it. */
async function openLocalStore() {
  const folder = path.resolve(process.env.PGLITE_DIR || '.data/pglite');
  if (!fs.existsSync(path.join(folder, 'PG_VERSION'))) throw new Stop(`There is no store on this computer yet (${folder}).`);
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');

  // It has the names and the phones of customers: deleted at the end, also after an error.
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'store-copy-'));
  const remove = () => fs.rmSync(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  try {
    const before = listing(folder);
    fs.cpSync(folder, copy, { recursive: true });
    if (listing(folder) !== before) throw new Stop('The store of this computer was changing during the copy. Close it, then try again.');
    // Written by a store that is open: the copy is opened by this program only.
    fs.rmSync(path.join(copy, 'postmaster.pid'), { force: true });
    const client = new PGlite(copy);
    await client.waitReady;
    const db = drizzle({ client });
    await migrate(db, { migrationsFolder: path.resolve('drizzle') });
    return {
      db,
      close: async () => {
        await client.close();
        remove();
      },
    };
  } catch (error) {
    remove();
    throw error;
  }
}

async function main() {
  loadEnv();
  const { copyStore, storeContent } = await import('../src/db/copy');
  type DB = Parameters<typeof copyStore>[0];
  const address = await onlineAddress();

  const local = await openLocalStore();
  const pool = await createPool(address, { max: 1 });
  try {
    const here = local.db as unknown as DB;
    const content = await storeContent(here);

    // The sample account of .env.example is public: online, everyone could sign in with it.
    const { admins } = await import('../src/db/schema');
    const { verifyPassword } = await import('../src/lib/password');
    const sample = /^ADMIN_PASSWORD=(.+)$/m.exec(fs.readFileSync('.env.example', 'utf8'))?.[1].trim() ?? '';
    for (const admin of await here.select().from(admins)) {
      if (sample && (await verifyPassword(sample, admin.passwordHash))) {
        throw new Stop(`The account ${admin.email} still has the sample password, which is public. Change it first, in the admin panel (/admin/account).`);
      }
    }

    console.log('Connecting to the online database...');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    await pool.query('select 1').catch((error: unknown) => {
      throw new Stop(connectionProblem(error));
    });
    const db = drizzle(pool);
    await migrate(db, { migrationsFolder: path.resolve('drizzle') });

    const there = db as unknown as DB;
    const online = await storeContent(there);
    if (online.orders > 0) throw new Stop(`The online store already has ${online.orders} order(s): nothing was copied, to keep them.`);
    if (online.countries + online.products + online.accounts > 0) {
      console.log(`The online store already has ${online.countries} countries and ${online.products} products.`);
      const answer = await ask('Replace them with the store of this computer? Type yes: ');
      if (!/^(yes|y|oui|o|نعم)$/i.test(answer)) throw new Stop('Nothing was changed.');
    }

    console.log('Copying...');
    await copyStore(here, there);
    console.log(`Done: ${content.countries} countries, ${content.cities} cities, ${content.products} products, ${content.images} images, ${content.accounts} account(s).`);
    if (content.orders > 0) console.log(`The ${content.orders} orders of this computer were not copied.`);
  } finally {
    await pool.end();
    await local.close();
  }
}

main().catch((error: unknown) => {
  if (error instanceof Stop) console.error(error.message);
  else console.error(error);
  process.exit(1);
});
