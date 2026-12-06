import { loadEnv } from './env';

async function main() {
  loadEnv();
  const { getDb, isLocalDatabase } = await import('../src/db');
  const { seedDatabase } = await import('../src/db/seed');
  if (isLocalDatabase()) {
    console.log('Local database: stop `npm run dev` first, the app seeds it automatically on start.');
  }
  const db = await getDb(); // the local database migrates and seeds itself here
  if (!isLocalDatabase()) await seedDatabase(db, { log: (m) => console.log(`✓ ${m}`) });
  console.log('✓ seed finished');
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
