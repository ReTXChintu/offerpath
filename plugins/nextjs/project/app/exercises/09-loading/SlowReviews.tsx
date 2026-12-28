import { sleep } from "@/lib/data";

// A slow Server Component (2 seconds), like a slow API.
export default async function SlowReviews() {
  await sleep(2000);
  return (
    <ul data-testid="reviews">
      <li>Great course! ★★★★★</li>
      <li>Streaming is magic. ★★★★☆</li>
    </ul>
  );
}
