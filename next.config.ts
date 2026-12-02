import type { NextConfig } from 'next';
const config: NextConfig = {
  serverExternalPackages: ['@prisma/client', 'exceljs', 'bwip-js'],
  poweredByHeader: false,
  experimental: { cpus: 1, turbopackFileSystemCacheForBuild: false },
  // The mobile service worker must always be revalidated so a new release replaces it promptly.
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};
export default config;
