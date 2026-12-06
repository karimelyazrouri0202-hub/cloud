import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite (local Postgres) ships WASM files and pg has optional native bindings: load both from node_modules.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
};

export default nextConfig;
