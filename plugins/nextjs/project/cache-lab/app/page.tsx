import Link from "next/link";

export default function Home() {
  return (
    <div>
      <h1>cache-lab</h1>
      <p>This app runs with <code>cacheComponents: true</code> (see <code>cache-lab/next.config.ts</code>).</p>
      <Link href="/exercises/17-use-cache">Exercise 17 exercise →</Link>
    </div>
  );
}
