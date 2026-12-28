// notFound() for an unknown slug, with the folder's not-found.tsx.
export default async function check(ctx, t) {
  const missing = await ctx.get('/exercises/07-dynamic-routes/no-such-post');
  if (ctx.down(missing)) return;
  t.ok(missing.status === 404, 'An unknown slug answers HTTP 404', `Got ${missing.status}. Call notFound() when getPost finds nothing.`);
  t.ok(missing.text.includes('No such post'), 'It shows your not-found.tsx ("No such post")', 'Make not-found.tsx render <h1>No such post</h1>.');
  const ok = await ctx.get('/exercises/07-dynamic-routes/hello-nextjs');
  t.ok(ok.status === 200 && /<h1[^>]*>Hello Next\.js<\/h1>/.test(ok.html), 'A known post still works (200)', `Got ${ok.status}.`);
}
