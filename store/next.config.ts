import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite (local Postgres) ships WASM files and pg has optional native bindings: load both from node_modules.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  // The local database (20 MB) is never used online: without it, the store starts faster on Vercel.
  outputFileTracingExcludes: process.env.VERCEL ? { '/**': ['node_modules/@electric-sql/pglite/**'] } : undefined,
  poweredByHeader: false,
  // Address of the uploaded images and videos (why it is not in `app`: see the file).
  async rewrites() {
    return [{ source: '/media/:id', destination: '/api/media/:id' }];
  },
  // Pages moved into «الإعدادات», and the home page editor moved to «المتجر الإلكتروني» (December 2026): old links
  // and bookmarks still open them.
  async redirects() {
    return [
      ...['markets', 'integrations', 'pixels', 'blacklist', 'team'].map((page) => ({
        source: `/admin/${page}/:path*`,
        destination: `/admin/settings/${page}/:path*`,
        permanent: false,
      })),
      ...['/admin/home', '/admin/settings/home'].map((source) => ({
        source: `${source}/:path*`,
        destination: '/admin/online-store/:path*',
        permanent: false,
      })),
    ];
  },
};

export default nextConfig;
