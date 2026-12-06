import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const apiOrigin = (process.env.RADISTES_API_ORIGIN || 'http://127.0.0.1:8081').replace(/\/$/, '');
    return [{ source: '/api/v1/:path*', destination: `${apiOrigin}/api/v1/:path*` }];
  },
};

export default (phase) => ({
  ...nextConfig,
  ...(phase === PHASE_DEVELOPMENT_SERVER && process.env.RADISTES_DEV_DIST_DIR
    ? { distDir: process.env.RADISTES_DEV_DIST_DIR }
    : {}),
});
