const file = 'jobs-api.ts';
const MISTAKES = [
  ['open() asks for another status', { file, find: "status: 'open'", replace: "status: 'all'" }],
  ['open() forgets to sort', { file, find: 'job.title).sort()', replace: 'job.title)' }],
  ['open() lets the error through', { file, find: '\n      catchError(() => of([])),', replace: '' }],
  ['close() sends a DELETE', { file, find: "patch(`/api/jobs/${id}`, { status: 'closed' })", replace: 'delete(`/api/jobs/${id}`)' }],
  ['close() sends another body', { file, find: "status: 'closed'", replace: "status: 'open' + ''" }],
  ['close() closes another job', { file, find: '/api/jobs/${id}`', replace: '/api/jobs/${id + 1}`' }],
  ['close() swallows the error', { file, find: "{ status: 'closed' })", replace: "{ status: 'closed' }).pipe(catchError(() => of(null)))" }],
];

export default async function check(ctx, t) {
  const { results, mutants } = await ctx.tests(MISTAKES.map(([, m]) => m));
  if (!results.length) return t.fail('There are tests', 'No test was found. Write them with it(…).');
  for (const r of results) t.ok(!r.error, `Passes: ${r.title}`, r.error && ctx.describe(r.error));
  if (results.some((r) => r.error)) return;
  MISTAKES.forEach(([what], i) =>
    t.ok(mutants[i].some((r) => r.error), `Noticed: ${what}`, `All your tests still pass when ${what}.`),
  );
}
