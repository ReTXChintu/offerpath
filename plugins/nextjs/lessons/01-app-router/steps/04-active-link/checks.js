// usePathname marks the active link; useRouter navigates in code.
const USE_CLIENT = /^\s*["']use client["']/;

export default async function check(ctx, t) {
  ctx.has('app/exercises/03-links/NavLinks.tsx', [
    [USE_CLIENT, 'NavLinks.tsx starts with "use client"', 'Hooks only work in Client Components: make "use client" the first line.'],
    [/usePathname\s*\(/, 'It reads the path with usePathname()', 'Import usePathname from next/navigation and call it in the component.'],
    [/useRouter\s*\(/, 'It gets the router with useRouter()', 'Import useRouter from next/navigation (not next/router).'],
    [/from\s+["']next\/router["']/, 'It does not use next/router', 'next/router is the Pages Router. Use next/navigation in the App Router.', true],
    [/\.push\s*\(/, 'The button calls router.push(...)', 'Give the button an onClick that pushes the path of page C.'],
  ]);
  const r = await ctx.get('/exercises/03-links/b');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'Page B answers 200', `Got ${r.status}.`);
  const anchors = [...r.html.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
  const bLink = anchors.find((a) => a.includes('href="/exercises/03-links/b"'));
  const aLink = anchors.find((a) => a.includes('href="/exercises/03-links"'));
  t.ok(bLink && bLink.includes('aria-current="page"'), 'On page B, the "Page B" link has aria-current="page"', 'Compare the pathname with each link\'s href and set aria-current="page" on the match.');
  t.ok(bLink && /class="[^"]*\bactive\b/.test(bLink), 'On page B, the "Page B" link has the class "active"', 'Set className="active" on the active link too.');
  t.ok(aLink && !aLink.includes('aria-current'), 'The "Page A" link is not marked on page B', 'Only the link of the current page gets aria-current.');
  t.ok(/<button[^>]*>Go to C<\/button>/.test(r.html), 'A "Go to C" button is shown', 'Add a button with the text Go to C.');
}
