import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: { externalDir: true },
  outputFileTracingRoot: path.join(here, ".."),
  serverExternalPackages: ["@solana/web3.js"],
  webpack(config) {
    config.resolve.alias["@agent"] = path.join(here, "../agent");
    config.resolve.alias["@"] = here;
    // The agent sources import their own files with a .js ending; point those at the .ts files.
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
  async redirects() {
    return [{ source: "/burn", destination: "/burns", permanent: false }];
  },
  /** The filtered runs list and the setup-day replay keep their old addresses but are served from cached pages. */
  async rewrites() {
    // beforeFiles: the plain /app/runs and /app/replay pages exist, so these must be tried before them.
    return { beforeFiles: [
      { source: "/app/runs", has: [{ type: "query", key: "f", value: "(?<f>harvested|skipped|failed|missed)" }], destination: "/app/runs/by/:f" },
      { source: "/app/runs", has: [{ type: "query", key: "day", value: "(?<day>\\d{4}-\\d{2}-\\d{2})" }], destination: "/app/runs/day/:day" },
      { source: "/app/replay", has: [{ type: "query", key: "run", value: "setup" }], destination: "/app/replay/setup" },
    ] };
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
