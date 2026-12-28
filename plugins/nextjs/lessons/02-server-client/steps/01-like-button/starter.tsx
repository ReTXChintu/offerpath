// ==== file: app/exercises/04-server-client/LikeButton.tsx ====
// Exercise 4
// TODO: a button that starts at the initialLikes prop (a number) and adds 1 on each click.
// The text must be "Likes: N". This needs state and an event handler.

export default function LikeButton() {
  return <button>Likes: 0</button>;
}

// ==== file: app/exercises/04-server-client/page.tsx ====
import { readFile } from "node:fs/promises";
import LikeButton from "./LikeButton";

// Exercise 4: this is a Server Component (no "use client").
// It can read files from disk. A Client Component cannot.
// TODO: read data/likes.json on the server (readFile is imported) and pass its
// likes number to LikeButton as the initialLikes prop.

export default function ServerClientPage() {
  return (
    <div>
      <h1>Exercise 4: Server vs Client</h1>
      <p>This text is rendered on the server only.</p>
      <LikeButton />
    </div>
  );
}
