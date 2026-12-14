import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack(config) {
    config.module.rules.push({
      test: /reportTemplateFingerprint\.js$/,
      include: path.join(frontendRoot, "src", "lib"),
      use: [
        {
          loader: path.join(
            frontendRoot,
            "scripts",
            "report-template-loader.cjs",
          ),
        },
      ],
    });
    return config;
  },
  async rewrites() {
    const apiOrigin = (
      process.env.RADISTER_API_ORIGIN || "http://127.0.0.1:8081"
    ).replace(/\/$/, "");
    return [
      { source: "/api/v1/:path*", destination: `${apiOrigin}/api/v1/:path*` },
    ];
  },
};

export default (phase) => ({
  ...nextConfig,
  ...(phase === PHASE_DEVELOPMENT_SERVER && process.env.RADISTER_DEV_DIST_DIR
    ? { distDir: process.env.RADISTER_DEV_DIST_DIR }
    : {}),
});
