// The ISR list page with links.
export default async function check(ctx, t) {
  ctx.has('app/exercises/27-final/jobs/page.tsx', [
    [/export\s+const\s+revalidate\s*=\s*60\b/, 'jobs/page.tsx exports revalidate = 60 (ISR)', 'Add a top-level exported constant revalidate with the value 60.'],
    [/<Link\b/, 'It uses <Link>', 'Use Link from next/link for each job.'],
  ]);
  const r = await ctx.get('/exercises/27-final/jobs');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The list answers 200', `Got ${r.status}. Look at the dev server output below.`);
  const list = ctx.items(r.html, 'job-list');
  t.ok(list !== null, 'There is a <ul data-testid="job-list">', 'Render the jobs inside <ul data-testid="job-list">.');
  t.ok((list ?? []).some((x) => x.includes('Senior React Developer')) && (list ?? []).some((x) => x.includes('Next.js Platform Engineer')), 'Every job is listed', `The list shows ${JSON.stringify(list)}.`);
  t.ok(r.html.includes('href="/exercises/27-final/jobs/1"') && r.html.includes('href="/exercises/27-final/jobs/2"'), 'Each job links to its detail page', 'Give each Link the href /exercises/27-final/jobs/ followed by the job id.');
}
