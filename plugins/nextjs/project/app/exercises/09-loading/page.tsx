import { sleep } from "@/lib/data";
import SlowReviews from "./SlowReviews";

// Exercise 9
// TODO: let the stats show first and stream the slow reviews in later,
// with "Loading reviews..." until they arrive.

export default async function DashboardPage() {
  await sleep(800); // pretend to load stats
  return (
    <div>
      <h1>Exercise 9: loading and streaming</h1>
      <p data-testid="stats">Stats: 42 users, 7 orders</p>
      <h2>Reviews</h2>
      <SlowReviews />
    </div>
  );
}
