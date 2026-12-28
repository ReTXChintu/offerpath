// A Server Component reads data and passes it to a Client Component with state.
const USE_CLIENT = /^\s*["']use client["']/;

export default async function check(ctx, t) {
  ctx.has('app/exercises/04-server-client/LikeButton.tsx', [
    [USE_CLIENT, 'LikeButton.tsx starts with "use client"', 'useState and onClick need a Client Component: make "use client" its first line.'],
    [/useState\s*(<[^>]*>)?\s*\(\s*initialLikes\b/, 'The count starts from the initialLikes prop', 'Start the state with the prop: useState with initialLikes.'],
    [/onClick=/, 'The button has an onClick handler', 'Add an onClick that adds 1.'],
  ]);
  ctx.has('app/exercises/04-server-client/page.tsx', [
    [USE_CLIENT, 'page.tsx stays a Server Component (no "use client")', 'Remove "use client" from page.tsx: it reads a file, which only the server can do.', true],
    [/await\s+readFile\s*\(/, 'page.tsx reads data/likes.json with readFile', 'Await readFile with the path "data/likes.json" and "utf8".'],
    [/initialLikes=\{/, 'page.tsx passes initialLikes as a prop', 'Pass the number to LikeButton as initialLikes.'],
  ]);
  const r = await ctx.get('/exercises/04-server-client');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  const shown = /<button[^>]*>Likes: (\d+)<\/button>/.exec(r.html)?.[1];
  t.ok(shown === '7', 'The button starts at "Likes: 7" (from data/likes.json)', shown === undefined ? 'There is no button with the text "Likes: N".' : `The button shows Likes: ${shown}. It should start at the likes value in data/likes.json (7).`);
}
