import Link from "next/link";
import { getPosts } from "@/lib/data";

export default async function PostsIndex() {
  const posts = await getPosts();
  return (
    <div>
      <h1>Exercise 7: dynamic routes</h1>
      <ul>
        {posts.map((p) => (
          <li key={p.slug}>
            <Link href={`/exercises/07-dynamic-routes/${p.slug}`}>{p.title}</Link>
          </li>
        ))}
        <li><Link href="/exercises/07-dynamic-routes/docs/guides/routing/basics">Catch-all: docs/guides/routing/basics</Link></li>
      </ul>
    </div>
  );
}
