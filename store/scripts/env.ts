/** Loads .env.local then .env (Node's built-in loader). Existing variables are never overwritten. */
export function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    try {
      process.loadEnvFile(file);
    } catch {
      // optional file
    }
  }
}
