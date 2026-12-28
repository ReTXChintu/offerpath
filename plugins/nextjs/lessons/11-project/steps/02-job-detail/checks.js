// The detail page: awaited params, notFound() for a missing job.
export default async function check(ctx, t) {
  ctx.has('app/exercises/27-final/jobs/[id]/page.tsx', [
    [/await\s+params/, 'It awaits params', 'Read id from the awaited params.'],
    [/notFound\s*\(\s*\)/, 'It calls notFound()', 'Call notFound from next/navigation when the job is missing.'],
  ]);
  const one = await ctx.get('/exercises/27-final/jobs/1');
  if (ctx.down(one)) return;
  t.ok(one.status === 200 && /<h1[^>]*>Senior React Developer<\/h1>/.test(one.html), '/jobs/1 shows the title in an <h1>', `Got ${one.status}. Render the job's title in an h1.`);
  t.ok(/<p[^>]*>Acme<\/p>/.test(one.html), '/jobs/1 shows the company in a <p>', "Render the job's company in a p.");
  const two = await ctx.get('/exercises/27-final/jobs/2');
  t.ok(/<h1[^>]*>Next\.js Platform Engineer<\/h1>/.test(two.html), '/jobs/2 shows its own job', 'Load the job by the id in the URL.');
  const none = await ctx.get('/exercises/27-final/jobs/999');
  t.ok(none.status === 404, '/jobs/999 answers 404', `Got ${none.status}. Call notFound() for a missing job.`);
}
