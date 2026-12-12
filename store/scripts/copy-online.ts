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
import { createInterface } from 'node:readline/promises';
import { createPool, withPassword } from '../src/db/connection';
import { loadEnv } from './env';

/** A mistake the user can fix: shown alone, without the program's details. */
class Stop extends Error {}

/** Asks for a secret: a * is shown for each character. */
function askSecret(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Stop('Run this command in a terminal: it asks for the password.');
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  return new Promise((resolve) => {
    let value = '';
    const finish = () => {
      stdin.off('data', read);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const read = (text: string) => {
      // Some terminals put marks around a pasted text.
      for (const char of text.replace(/\x1b\[20[01]~/g, '')) {
        if (char === '\r' || char === '\n') {
          finish();
          return resolve(value.trim());
        }
        if (char === '\x03') {
          finish();
          process.exit(130);
        }
        if (char === '\x7f' || char === '\b') {
          if (value) stdout.write('\b \b');
          value = value.slice(0, -1);
        } else if (char === '\x16') {
          // Ctrl+V reached this program instead of pasting.
          stdout.write(`\n(To paste here, click the right mouse button.)\n${question}${'*'.repeat(value.length)}`);
        } else if (char >= ' ') {
          value += char;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', read);
  });
}

async function ask(question: string): Promise<string> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+C closes the question without an answer.
  const cancelled = new Promise<never>((_, reject) => lines.once('close', () => reject(new Stop('Nothing was changed.'))));
  try {
    return (await Promise.race([lines.question(question), cancelled])).trim();
  } finally {
    cancelled.catch(() => {});
    lines.close();
  }
}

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

/** The address of the online database, with its password. */
async function onlineAddress(): Promise<string> {
  const given = (process.argv[2]?.trim() || (await ask('Address of the online database: '))).replace(/^["']|["']$/g, '');
  if (!/^postgres(ql)?:\/\//.test(given)) throw new Stop('This is not the address of a database: it must start with postgresql://');
  if (/@db\.[a-z0-9]+\.supabase\.co[:/]/.test(given)) {
    throw new Stop('This address only works on IPv6 networks. In Supabase, open "Connect" and copy the "Transaction pooler" address.');
  }
  const marked = withPassword(given, 'x') !== given;
  const address = marked ? withPassword(given, process.env.DATABASE_PASSWORD?.trim() || (await askSecret('Password of the database: '))) : given;
  if (!URL.canParse(address)) throw new Stop('This address cannot be read. Copy it again from Supabase, without changing [YOUR-PASSWORD].');
  return address;
}

/** What went wrong while connecting, in plain words. */
function connectionProblem(error: unknown): string {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const text = cause instanceof Error ? cause.message : String(cause);
  if (/password authentication failed/i.test(text)) {
    return 'The password is wrong. Check it before you try again: after several mistakes, Supabase may block this computer for a while.';
  }
  if (/tenant|user .*not found/i.test(text)) return 'Supabase does not know this address. Copy it again from "Connect".';
  return `The online database does not answer: ${text}`;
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
