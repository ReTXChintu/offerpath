// ==== file: app/exercises/07-dynamic-routes/[slug]/page.tsx ====
import { getPost, getPosts } from "@/lib/data";

// Pre-render these slugs at build time (SSG). Other slugs render on demand.
export async function generateStaticParams() {
  const posts = await getPosts();
  return posts.map((p) => ({ slug: p.slug }));
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params; // params is a Promise in Next 15+
  const post = await getPost(slug);
  if (!post) return <h1>Post not found</h1>;
  return (
    <article>
      <h1>{post.title}</h1>
      <p>{post.body}</p>
    </article>
  );
}

// ==== file: app/exercises/07-dynamic-routes/docs/[...parts]/page.tsx ====
// Catch-all segment: parts is an array of all remaining URL segments.
export default async function DocsPage({ params }: { params: Promise<{ parts: string[] }> }) {
  const { parts } = await params;
  return (
    <div>
      <h1>Docs</h1>
      <p data-testid="parts">{parts.join(" / ")}</p>
    </div>
  );
}
