// A client wrapper with server-rendered children.
const USE_CLIENT = /^\s*["']use client["']/;

export default async function check(ctx, t) {
  ctx.has('app/exercises/05-composition/Collapsible.tsx', [
    [USE_CLIENT, 'Collapsible.tsx starts with "use client"', 'It keeps state, so it must be a Client Component.'],
    [/useState\s*(<[^>]*>)?\s*\(\s*true\s*\)/, 'open starts as true', 'Start the state at true, so the box is open at first.'],
    [/\bchildren\b/, 'It uses the children prop', 'Render the children prop: that is where the server facts arrive.'],
    [/onClick=/, 'The button toggles open', 'Give the button an onClick that flips open.'],
  ]);
  const r = await ctx.get('/exercises/05-composition');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.ok(/<button[^>]*>Server facts \(click to toggle\)<\/button>/.test(r.html), 'The button shows the title', 'Render a button with the title prop as its text.');
  const body = ctx.testid(r.html, 'collapsible-body') ?? '';
  t.ok(r.html.includes('data-testid="collapsible-body"'), 'There is a <div data-testid="collapsible-body">', 'Wrap the children in a div with data-testid="collapsible-body".');
  t.ok(body.includes('Read from data/likes.json'), 'The server-rendered facts are inside the box', 'Render the children inside the collapsible-body div while open.');
}
