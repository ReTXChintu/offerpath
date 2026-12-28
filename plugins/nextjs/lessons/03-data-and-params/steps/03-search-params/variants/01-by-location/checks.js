// Filter by ?location= (exact match, any case).
export default async function check(ctx, t) {
  ctx.has('app/exercises/08-search-params/page.tsx', [
    [/await\s+searchParams/, 'The page awaits searchParams', 'Await searchParams before reading location.'],
  ]);
  const list = async (q) => ctx.items((await ctx.get(`/exercises/08-search-params${q}`)).html, 'results') ?? [];
  const first = await ctx.get('/exercises/08-search-params');
  if (ctx.down(first)) return;
  t.equal((ctx.items(first.html, 'results') ?? []).length, 5, 'Without ?location every job is shown', 'With no location, keep every job.');
  t.equal(await list('?location=remote'), ['React Developer', 'Go Developer'], '?location=remote shows the two remote jobs', 'Compare the lower-cased location with the lower-cased query.');
  t.equal(await list('?location=PUNE'), ['Node.js Backend Developer'], '?location=PUNE shows the Pune job (case does not matter)', 'Lower-case the query before comparing.');
  t.equal(await list('?location=Paris'), [], '?location=Paris shows no jobs', 'An unknown place keeps no jobs.');
}
