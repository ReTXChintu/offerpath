import path from "node:path";
import type { NextConfig } from "next";

// This small app uses the Next.js 16 caching model: Cache Components.
const nextConfig: NextConfig = {
  cacheComponents: true,
  // next, react and typescript are installed two folders up (the plugin's node_modules).
  turbopack: { root: path.join(__dirname, "..", "..") },
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
