import { readFile } from "node:fs/promises";

// A Server Component: it reads a file, so it can never run in the browser.
export default async function ServerFacts() {
  const { likes } = JSON.parse(await readFile("data/likes.json", "utf8")) as { likes: number };
  return (
    <ul>
      <li>Rendered on the server at {new Date().toISOString()}</li>
      <li>Read from data/likes.json: {likes} likes</li>
      <li>No JavaScript for this list is sent to the browser.</li>
    </ul>
  );
}
