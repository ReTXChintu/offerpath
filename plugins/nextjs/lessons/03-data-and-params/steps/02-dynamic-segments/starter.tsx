// ==== file: app/exercises/07-dynamic-routes/[slug]/page.tsx ====
import { getPost, getPosts } from "@/lib/data";

// Exercise 7: the folder [slug] matches any value, e.g. /exercises/07-dynamic-routes/hello-nextjs
// TODO 1: show the post for the slug in the URL: its title in an h1 and its body in a p.
//         No post: <h1>Post not found</h1>.
// TODO 2: tell Next.js which slugs to pre-render at build time (every post's slug).

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  return <h1>TODO: show the post</h1>;
}

// ==== file: app/exercises/07-dynamic-routes/docs/[...parts]/page.tsx ====
// Exercise 7: catch-all. /exercises/07-dynamic-routes/docs/a/b/c gives parts = ["a", "b", "c"]
// TODO: show the URL segments joined by " / " inside <p data-testid="parts">.

export default async function DocsPage({ params }: { params: Promise<{ parts: string[] }> }) {
  return (
    <div>
      <h1>Docs</h1>
      <p data-testid="parts">TODO</p>
    </div>
  );
}
