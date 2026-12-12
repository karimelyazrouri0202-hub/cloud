import fs from 'node:fs';
import path from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { createPool, databaseUrl } from './connection';
import * as schema from './schema';

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

type DbState = { ready?: Promise<DB> };
const globalState = globalThis as unknown as { __codStoreDb?: DbState };
const state: DbState = (globalState.__codStoreDb ??= {});

async function connect(): Promise<DB> {
  const url = databaseUrl();

  if (url) {
    // Production: a real PostgreSQL server (Supabase, Neon, your own VPS...).
    // `npm run db:migrate` updates its tables (Vercel runs it with each release, see vercel.json).
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const pool = await createPool(url, {
      max: Number(process.env.DATABASE_POOL_MAX) || 5,
      idleTimeoutMillis: process.env.VERCEL ? 5000 : 30_000,
    });
    if (process.env.VERCEL) {
      // Vercel pauses the server when nobody visits: its waiting connections are closed first, as a paused server
      // would keep them open for nothing, then find them cut.
      const { attachDatabasePool } = await import('@vercel/functions/db-connections');
      attachDatabasePool(pool);
    }
    return drizzle(pool, { schema }) as unknown as DB;
  }

  // Development: PostgreSQL compiled to WebAssembly, stored in ./.data/pglite. Nothing to install.
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  // The ignore comments keep the bundler from tracing the whole project into the server output:
  // these folders are only read at runtime, in development.
  const dataDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.PGLITE_DIR || '.data/pglite');
  fs.mkdirSync(/*turbopackIgnore: true*/ dataDir, { recursive: true });
  const client = new PGlite(dataDir);
  await client.waitReady;
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: path.resolve(/*turbopackIgnore: true*/ process.cwd(), 'drizzle') });
  const { seedDatabase } = await import('./seed');
  await seedDatabase(db as unknown as DB, { log: (m) => console.log(`[db] ${m}`) });
  return db as unknown as DB;
}

/** Returns the shared database connection (created once per server process). */
export function getDb(): Promise<DB> {
  state.ready ??= connect().catch((error) => {
    state.ready = undefined;
    throw error;
  });
  return state.ready;
}

export { schema };
