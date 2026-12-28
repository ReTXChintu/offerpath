// next/dynamic with ssr: false and a loading fallback.
const USE_CLIENT = /^\s*["']use client["']/;

export default async function check(ctx, t) {
  ctx.has('app/exercises/25-performance/ChartLoader.tsx', [
    [USE_CLIENT, 'ChartLoader.tsx keeps "use client"', 'ssr: false is only allowed in Client Components: keep "use client".'],
    [/from\s+["']next\/dynamic["']/, 'It imports next/dynamic', 'Import dynamic from next/dynamic.'],
    [/dynamic\s*\(\s*\(\)\s*=>\s*import\s*\(\s*["']\.\/HeavyChart["']\s*\)/, 'It lazy loads ./HeavyChart', 'Call dynamic with a function that imports ./HeavyChart.'],
    [/import\s+HeavyChart\s+from/, 'The static import is gone', 'Delete the static import of HeavyChart, or it stays in the bundle.', true],
    [/ssr\s*:\s*false/, 'It skips server rendering (ssr: false)', 'Pass ssr: false in the options.'],
  ]);
  const r = await ctx.get('/exercises/25-performance');
  if (ctx.down(r)) return;
  t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}. Look at the dev server output below.`);
  t.ok(r.html.includes('Loading chart...'), 'The server HTML shows "Loading chart..."', 'Add a loading option that returns <p>Loading chart...</p>.');
  t.ok(!r.html.includes('data-testid="chart"'), 'The chart itself is not in the server HTML', 'With ssr: false the chart renders only in the browser.');
}
