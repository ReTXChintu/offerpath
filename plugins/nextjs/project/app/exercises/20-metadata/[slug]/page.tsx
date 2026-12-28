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
