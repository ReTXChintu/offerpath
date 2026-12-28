import { connection } from "next/server";

// Exercise 17 (cache-lab, Cache Components model)
// Right now this runs on EVERY request: reload the page and the number changes.
// TODO: cache getStats for minutes, under the tag "stats". The line that waits for a
//       real request can't stay in a cached function.

export async function getStats() {
  await connection();
  await new Promise((r) => setTimeout(r, 300)); // pretend this is a slow DB query
  return {
    views: Math.floor(Math.random() * 1_000_000),
    at: new Date().toISOString(),
  };
}
