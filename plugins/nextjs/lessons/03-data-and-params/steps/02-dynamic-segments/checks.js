// [slug] with awaited params and generateStaticParams; a catch-all.
export default async function check(ctx, t) {
  ctx.has('app/exercises/07-dynamic-routes/[slug]/page.tsx', [
    [/await\s+params/, 'The post page awaits params (a Promise since Next 15)', 'Await params before reading slug.'],
    [/export\s+(async\s+)?function\s+generateStaticParams/, 'It exports generateStaticParams()', 'Export generateStaticParams, returning one object with a slug per post.'],
  ]);
  ctx.has('app/exercises/07-dynamic-routes/docs/[...parts]/page.tsx', [
    [/await\s+params/, 'The docs page awaits params', 'Await params before reading parts.'],
  ]);
  const a = await ctx.get('/exercises/07-dynamic-routes/hello-nextjs');
  if (ctx.down(a)) return;
  t.ok(/<h1[^>]*>Hello Next\.js<\/h1>/.test(a.html), '/hello-nextjs shows <h1>Hello Next.js</h1>', `Got ${a.status}. Load the post with getPost(slug) and render its title in an h1.`);
  t.ok(a.html.includes('The App Router uses folders for routes.'), '/hello-nextjs shows the post body', "Render the post's body in a p.");
  const b = await ctx.get('/exercises/07-dynamic-routes/caching-101');
  t.ok(/<h1[^>]*>Caching 101<\/h1>/.test(b.html), '/caching-101 shows its own title', 'Use the slug from params, not a fixed post.');
  const c = await ctx.get('/exercises/07-dynamic-routes/no-such-post');
  t.ok(/<h1[^>]*>Post not found<\/h1>/.test(c.html), 'An unknown slug shows "Post not found"', 'When getPost returns nothing, render <h1>Post not found</h1>.');
  const d = await ctx.get('/exercises/07-dynamic-routes/docs/guides/routing/basics');
  const parts = ctx.testid(d.html, 'parts');
  t.equal(parts, 'guides / routing / basics', 'The catch-all shows "guides / routing / basics"', `<p data-testid="parts"> shows ${JSON.stringify(parts)}. Join the parts array with " / ".`);
}
