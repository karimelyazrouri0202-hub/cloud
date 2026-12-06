import { defineConfig } from 'drizzle-kit';

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // file is optional
  }
}

const url = process.env.DATABASE_URL;

export default defineConfig(
  url
    ? { dialect: 'postgresql', schema: './src/db/schema.ts', out: './drizzle', dbCredentials: { url } }
    : {
        dialect: 'postgresql',
        driver: 'pglite',
        schema: './src/db/schema.ts',
        out: './drizzle',
        dbCredentials: { url: './.data/pglite' },
      },
);
