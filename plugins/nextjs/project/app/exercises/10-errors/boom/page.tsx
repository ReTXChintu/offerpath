import { connection } from "next/server";

// This page always throws. error.tsx (one folder up) should catch it.
// connection() makes the page render per request, so `next build` does not try to prerender it.
export default async function BoomPage() {
  await connection();
  throw new Error("Boom! Something broke while rendering.");
}
