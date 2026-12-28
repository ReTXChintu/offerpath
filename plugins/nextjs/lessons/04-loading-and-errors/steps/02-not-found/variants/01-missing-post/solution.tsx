// ==== file: app/exercises/07-dynamic-routes/[slug]/page.tsx ====
import { notFound } from "next/navigation";
import { getPost, getPosts } from "@/lib/data";

export async function generateStaticParams() {
  const posts = await getPosts();
  return posts.map((p) => ({ slug: p.slug }));
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) notFound(); // 404 + the nearest not-found.tsx
  return (
    <article>
      <h1>{post.title}</h1>
      <p>{post.body}</p>
    </article>
  );
}

// ==== file: app/exercises/07-dynamic-routes/[slug]/not-found.tsx ====
export default function PostNotFound() {
  return <h1>No such post</h1>;
}
