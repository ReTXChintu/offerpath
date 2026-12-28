// The same idea on other data: posts and company cities, in parallel.
export default async function check(ctx, t) {
  ctx.has('app/exercises/06-data-fetching/page.tsx', [
    [/export\s+default\s+async\s+function/, 'The page is an async Server Component', 'Make the page an async function so it can await the data.'],
    [/Promise\.all\s*\(/, 'It loads both with Promise.all (no waterfall)', 'Start both calls together with Promise.all.'],
  ]);
  const r = await ctx.get('/exercises/06-data-fetching');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.equal(ctx.items(r.html, 'posts'), ['Hello Next.js', 'Why Server Components', 'Caching 101'], 'Every post title is in <ul data-testid="posts">', `The posts list is ${JSON.stringify(ctx.items(r.html, 'posts'))}.`);
  t.equal(ctx.items(r.html, 'cities'), ['Remote', 'Bengaluru', 'Pune'], 'Every company city is in <ul data-testid="cities">', `The cities list is ${JSON.stringify(ctx.items(r.html, 'cities'))}.`);
}
