// ==== file: app/exercises/09-loading/loading.tsx ====
// Next.js wraps page.tsx in <Suspense fallback={<Loading />}> for you.
export default function Loading() {
  return <p>Loading dashboard...</p>;
}

// ==== file: app/exercises/09-loading/page.tsx ====
import { Suspense } from "react";
import { sleep } from "@/lib/data";
import SlowReviews from "./SlowReviews";

export default async function DashboardPage() {
  await sleep(800); // loading.tsx shows during this
  return (
    <div>
      <h1>Exercise 9: loading and streaming</h1>
      <p data-testid="stats">Stats: 42 users, 7 orders</p>
      <h2>Reviews</h2>
      <Suspense fallback={<p>Loading reviews...</p>}>
        <SlowReviews />
      </Suspense>
    </div>
  );
}
