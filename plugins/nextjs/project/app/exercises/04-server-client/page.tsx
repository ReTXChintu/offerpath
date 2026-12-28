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
