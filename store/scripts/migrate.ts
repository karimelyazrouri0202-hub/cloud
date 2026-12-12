import path from 'node:path';
import { createPool, databaseUrl } from '../src/db/connection';
import { loadEnv } from './env';

async function main() {
  loadEnv();
  const onVercel = Boolean(process.env.VERCEL);
  if (onVercel && process.env.VERCEL_ENV !== 'production') {
    console.log('Preview release: the online database is not changed.');
    return;
  }
  const url = databaseUrl();
  if (!url) {
    // Without a database the store would open on an error page: stop the release, the current one stays online.
    if (onVercel) throw new Error('DATABASE_URL is missing: add it in Vercel (Settings → Environment Variables), then redeploy.');
    console.log('DATABASE_URL is empty: the local database (PGlite) migrates itself when the app starts.');
    return;
  }
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const { migrate } = await import('drizzle-orm/node-postgres/migrator');
  const pool = await createPool(url, { max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(process.cwd(), 'drizzle') });
    console.log('✓ migrations applied');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
