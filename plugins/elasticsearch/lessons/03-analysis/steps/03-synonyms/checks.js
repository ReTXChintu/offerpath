export default async function check(ctx, t) {
  const { createJobs } = await ctx.load(['createJobs']);
  await ctx.call('createJobs runs', () => createJobs(ctx.client));
  await ctx.call('Jobs can be saved', () => ctx.fill('jobs', [
    { id: '1', title: 'JavaScript developer' },
    { id: '2', title: 'JS engineer' },
    { id: '3', title: 'Kubernetes administrator' },
    { id: '4', title: 'K8s consultant' },
    { id: '5', title: 'Machine learning researcher' },
    { id: '6', title: 'ML intern' },
    { id: '7', title: 'Learning coach for machine operators' },
  ]));
  const find = async (q, want, why) => {
    const r = await ctx.attempt(() => ctx.admin.search({ index: 'jobs', query: { match: { title: q } } }));
    const got = r.error ? [] : ctx.ids(r.value).sort();
    t.ok(!r.error && got.join() === want.join(), `"${q}" finds ${want.map((x) => `#${x}`).join(' and ')}`, r.error ? r.message : `It found ${got.length ? got.map((id) => `#${id}`).join(', ') : 'nothing'}. ${why}`);
  };
  await find('js', ['1', '2'], '"js" and "javascript" should count as the same word.');
  await find('JavaScript', ['1', '2'], 'It has to work in both directions, and in any case.');
  await find('k8s', ['3', '4'], '"k8s" and "kubernetes" should count as the same word.');
  await find('Kubernetes', ['3', '4'], 'It has to work in both directions, and in any case.');
  await find('ml', ['5', '6'], '"ml" should also find "machine learning", as a phrase: #7 only has the same two words somewhere.');
  const both = await ctx.attempt(() => ctx.admin.search({ index: 'jobs', query: { match: { title: { query: 'machine learning', operator: 'and' } } } }));
  t.ok(both.value && ctx.ids(both.value).includes('6'), '"machine learning" finds #6, the ML intern', both.error ? both.message : `It found ${ctx.ids(both.value).map((id) => `#${id}`).join(', ') || 'nothing'}.`);
  const stored = await ctx.attempt(() => ctx.admin.indices.analyze({ index: 'jobs', field: 'title', text: 'JS and K8s' }));
  t.equal(stored.error ? stored.message : stored.value.tokens.map((x) => x.token), ['js', 'and', 'k8s'], 'Nothing extra is stored in the index', 'The documents themselves were given synonyms. Then every new synonym needs a reindex. Use them only for the search text.');
}
