import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite (local Postgres) ships WASM files and pg has optional native bindings: load both from node_modules.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  poweredByHeader: false,
  // Pages moved into «الإعدادات» (December 2026): old links and bookmarks still open them.
  async redirects() {
    return ['home', 'markets', 'integrations', 'pixels', 'blacklist', 'team'].map((page) => ({
      source: `/admin/${page}/:path*`,
      destination: `/admin/settings/${page}/:path*`,
      permanent: false,
    }));
  },
};

export default nextConfig;
