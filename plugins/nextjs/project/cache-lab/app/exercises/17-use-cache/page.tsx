import { Suspense } from "react";
import { cookies } from "next/headers";
import { refreshStats } from "./actions";
import { getStats } from "./data";

// Exercise 17 — you do NOT need to change this file. Read it.
// - The heading is static: it goes into the static shell.
// - <Stats /> shows data from getStats() (data.ts). Make that cached.
// - <Greeting /> reads cookies(): request data must be inside <Suspense>.

async function Stats() {
  const stats = await getStats();
  return (
    <p data-testid="stats">
      Views: <strong data-testid="views">{stats.views}</strong> (computed at {stats.at})
    </p>
  );
}

async function Greeting() {
  const name = (await cookies()).get("name")?.value ?? "guest";
  return <p>Hello, {name}! (this part reads a cookie, so it streams per request)</p>;
}

export default function UseCachePage() {
  return (
    <div>
      <h1>Exercise 17: &quot;use cache&quot;</h1>
      <div className="box">
        <Suspense fallback={<p>Loading stats...</p>}>
          <Stats />
        </Suspense>
        <form action={refreshStats}>
          <button type="submit">Refresh stats</button>
        </form>
      </div>
      <div className="box">
        <Suspense fallback={<p>Loading greeting...</p>}>
          <Greeting />
        </Suspense>
      </div>
    </div>
  );
}
