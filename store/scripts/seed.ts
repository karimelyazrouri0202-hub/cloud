import { loadEnv } from './env';

async function main() {
  loadEnv();
  const { getDb } = await import('../src/db');
  const { databaseUrl } = await import('../src/db/connection');
  const { seedDatabase } = await import('../src/db/seed');
  const online = Boolean(databaseUrl());
  if (!online) {
    console.log('Local database: stop `npm run dev` first, the app seeds it automatically on start.');
  }
  const db = await getDb(); // the local database migrates and seeds itself here
  if (online) await seedDatabase(db, { log: (m) => console.log(`✓ ${m}`) });
  console.log('✓ seed finished');
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
