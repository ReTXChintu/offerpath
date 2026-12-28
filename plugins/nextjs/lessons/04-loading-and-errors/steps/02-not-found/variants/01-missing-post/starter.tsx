// ==== file: app/exercises/07-dynamic-routes/[slug]/page.tsx ====
import { getPost, getPosts } from "@/lib/data";

export async function generateStaticParams() {
  const posts = await getPosts();
  return posts.map((p) => ({ slug: p.slug }));
}

// TODO: an unknown slug must give a real 404 and the not-found page of this folder.
export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getPost(slug);
  if (!post) return <h1>Post not found</h1>;
  return (
    <article>
      <h1>{post.title}</h1>
      <p>{post.body}</p>
    </article>
  );
}

// ==== file: app/exercises/07-dynamic-routes/[slug]/not-found.tsx ====
// TODO: the 404 page for a post: a heading "No such post".
export default function PostNotFound() {
  return null;
}
