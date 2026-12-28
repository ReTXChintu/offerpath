// The section layout: nav, a counter that persists, and the page itself.
export default async function check(ctx, t) {
  ctx.has('app/exercises/02-layouts/layout.tsx', [
    [/\{\s*children\s*\}/, 'layout.tsx renders the children', 'The layout must render its children prop, or the pages never show.'],
    [/<Link\b/, 'layout.tsx uses <Link>', 'Use Link from next/link for the two nav links, so navigation stays on the client.'],
  ]);
  for (const [url, text] of [
    ['/exercises/02-layouts', 'Overview page'],
    ['/exercises/02-layouts/settings', 'Settings page'],
  ]) {
    const r = await ctx.get(url);
    if (ctx.down(r)) return;
    t.ok(r.status === 200, `${url} answers 200`, `Got ${r.status}.`);
    t.ok(r.html.includes(text), `${url} shows its page ("${text}")`, 'The page content is missing: render children in the layout.');
    t.ok(r.html.includes('data-testid="section-nav"'), `${url} has the layout's nav`, 'Render <nav data-testid="section-nav"> in layout.tsx.');
    t.ok(/href="\/exercises\/02-layouts\/settings"/.test(r.html) && /href="\/exercises\/02-layouts"/.test(r.html), `${url} links to Overview and Settings`, 'The nav needs a link to /exercises/02-layouts and one to /exercises/02-layouts/settings.');
    t.ok(r.html.includes('Layout counter'), `${url} shows the "Layout counter"`, 'Render the Counter with label "Layout counter" in the layout.');
  }
}
