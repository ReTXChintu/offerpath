// An async Server Component that loads two things in parallel.
export default async function check(ctx, t) {
  ctx.has('app/exercises/06-data-fetching/page.tsx', [
    [/export\s+default\s+async\s+function/, 'The page is an async Server Component', 'Make the page an async function so it can await the data.'],
    [/Promise\.all\s*\(/, 'It loads both with Promise.all (no waterfall)', 'Start both calls together with Promise.all instead of two awaits in a row.'],
    [/["']use client["']/, 'The page stays a Server Component', 'Remove "use client": data loading belongs on the server here.', true],
  ]);
  const r = await ctx.get('/exercises/06-data-fetching');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  const jobs = ctx.testid(r.html, 'jobs') ?? '';
  const companies = ctx.testid(r.html, 'companies') ?? '';
  t.ok(jobs.includes('React Developer') && jobs.includes('Go Developer') && jobs.includes('Full Stack Developer'), 'Every job title is in <ul data-testid="jobs">', jobs ? `The jobs list shows "${jobs.slice(0, 80)}". Render every job's title.` : 'There is no <ul data-testid="jobs"> with the job titles.');
  t.ok(companies.includes('Acme') && companies.includes('Globex') && companies.includes('Initech'), 'Every company name is in <ul data-testid="companies">', companies ? `The companies list shows "${companies.slice(0, 80)}". Render every company's name.` : 'There is no <ul data-testid="companies"> with the company names.');
}
