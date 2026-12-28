// loading.tsx for the page, Suspense for the slow part: one streamed response.
export default async function check(ctx, t) {
  ctx.has('app/exercises/09-loading/loading.tsx', [
    [/Loading dashboard\.\.\./, 'loading.tsx shows "Loading dashboard..."', 'Return <p>Loading dashboard...</p> from the Loading component.'],
  ]);
  ctx.has('app/exercises/09-loading/page.tsx', [
    [/<Suspense[\s>]/, 'page.tsx uses <Suspense>', 'Import Suspense from react and wrap SlowReviews in it.'],
  ]);
  const r = await ctx.get('/exercises/09-loading');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.ok(r.html.includes('Loading dashboard...'), 'The response starts with the loading.tsx fallback', 'loading.tsx must render "Loading dashboard..." (it is streamed first).');
  t.ok(r.html.includes('Loading reviews...'), 'The response contains the Suspense fallback "Loading reviews..."', 'Give the Suspense boundary around SlowReviews the fallback <p>Loading reviews...</p>.');
  t.ok(r.html.includes('Streaming is magic'), 'The reviews arrive later in the same response', 'Keep SlowReviews inside the Suspense boundary.');
  const fallback = r.html.indexOf('Loading reviews...');
  const reviews = r.html.indexOf('Streaming is magic');
  t.ok(fallback >= 0 && reviews > fallback, 'The fallback comes before the reviews (streamed)', 'The reviews should replace the fallback later in the stream, not block the page.');
}
