// ==== file: cache-lab/app/exercises/17-use-cache/data.ts ====
import { cacheLife, cacheTag } from "next/cache";

// Cached with Cache Components. The result is reused until it expires
// (cacheLife "minutes") or until someone calls updateTag/revalidateTag("stats").
export async function getStats() {
  "use cache";
  cacheLife("minutes");
  cacheTag("stats");
  await new Promise((r) => setTimeout(r, 300)); // pretend this is a slow DB query
  return {
    views: Math.floor(Math.random() * 1_000_000),
    at: new Date().toISOString(),
  };
}

// ==== file: cache-lab/app/exercises/17-use-cache/actions.ts ====
"use server";

import { updateTag } from "next/cache";

// updateTag: Server Actions only. Expires the "stats" entries now,
// so this user sees fresh data right after the action.
// (revalidateTag("stats", "max") would serve stale data once and refresh in the background.)
export async function refreshStats() {
  updateTag("stats");
}
