// ==== file: app/exercises/20-metadata/page.tsx ====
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

// ==== file: app/exercises/20-metadata/[slug]/page.tsx ====
import { getPost } from "@/lib/data";

// Exercise 20
// TODO: the <title> is the post's title and the description its body.
//       No post: the title "Post not found".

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
