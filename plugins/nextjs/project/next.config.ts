import path from "node:path";
import type { NextConfig } from "next";

// The classic caching model (no `cacheComponents`): `export const revalidate`,
// `fetch(url, { next: { revalidate } })` and route segment config work here.
// The Cache Components model ("use cache") lives in the small second app, ./cache-lab.
const nextConfig: NextConfig = {
  // next, react and typescript are installed one folder up (the plugin's node_modules).
  turbopack: { root: path.join(__dirname, "..") },
  // No AGENTS.md written into your project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
