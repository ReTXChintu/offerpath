// ==== file: app/exercises/04-server-client/LikeButton.tsx ====
"use client";
import { useState } from "react";

// Client Component: it has state and an onClick handler.
export default function LikeButton({ initialLikes }: { initialLikes: number }) {
  const [likes, setLikes] = useState(initialLikes);
  return <button onClick={() => setLikes(likes + 1)}>Likes: {likes}</button>;
}

// ==== file: app/exercises/04-server-client/page.tsx ====
import { readFile } from "node:fs/promises";
import LikeButton from "./LikeButton";

// Server Component: reads a file on the server and passes data down as props.
export default async function ServerClientPage() {
  const raw = await readFile("data/likes.json", "utf8");
  const { likes } = JSON.parse(raw) as { likes: number };
  return (
    <div>
      <h1>Exercise 4: Server vs Client</h1>
      <p>This text is rendered on the server only.</p>
      <LikeButton initialLikes={likes} />
    </div>
  );
}
