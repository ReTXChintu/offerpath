import Link from "next/link";
import { getPosts } from "@/lib/data";

// Exercise 20
// TODO: the page's <title> must be "Metadata Lesson" and its description
// "Learn the Next.js Metadata API". (The root layout adds " | Next Playground".)

export default async function MetadataPage() {
  const posts = await getPosts();
  return (
    <div>
      <h1>Exercise 20: metadata</h1>
      <ul>
        {posts.map((p) => (
          <li key={p.slug}>
            <Link href={`/exercises/20-metadata/${p.slug}`}>{p.title}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
