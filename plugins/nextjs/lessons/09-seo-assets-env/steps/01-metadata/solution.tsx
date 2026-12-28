// ==== file: app/exercises/20-metadata/page.tsx ====
import type { Metadata } from "next";
import Link from "next/link";
import { getPosts } from "@/lib/data";

export const metadata: Metadata = {
  title: "Metadata Lesson",
  description: "Learn the Next.js Metadata API",
};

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

// ==== file: app/exercises/20-metadata/[slug]/page.tsx ====
import type { Metadata } from "next";
import { getPost } from "@/lib/data";

// getPost is called twice (here and in the page). In real code wrap it in React cache()
// or use fetch, so Next de-duplicates it within one request.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return { title: "Post not found" };
  return {
    title: post.title,
    description: post.body,
    openGraph: { title: post.title, description: post.body },
  };
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  return (
    <article>
      <h1>{post?.title ?? "Post not found"}</h1>
      <p>{post?.body}</p>
    </article>
  );
}
