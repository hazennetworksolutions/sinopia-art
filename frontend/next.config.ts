import path from "node:path";
import type { NextConfig } from "next";

// The chain config lives one level up (platform/deploy/chains), so the
// bundler root is the monorepo root, not this folder.
const monorepoRoot = path.resolve(import.meta.dirname, "..");

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: { root: monorepoRoot },
  outputFileTracingRoot: monorepoRoot,
};

export default nextConfig;
