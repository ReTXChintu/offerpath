export default async function check(ctx, t) {
  const { jobsIndex } = await ctx.load(['jobsIndex']);
  const { admin, data } = ctx;
  const jobs = data.jobs();
  const extra = [
    { ...jobs[0], id: 'x-1', title: 'JavaScript engineers', description: 'For a K8s team.' },
    { ...jobs[0], id: 'x-2', title: 'C programmer', description: 'Firmware.' },
    { ...jobs[0], id: 'x-3', title: 'Release manager', description: 'Nothing else.' },
  ];
  const all = [...extra, ...jobs];
  await ctx.create('jobs', jobsIndex, all, 'id', 'An index can be made from jobsIndex, and all jobs fit in');
  const search = (body) => admin.search({ index: 'jobs', size: 300, _source: false, ...body });
  const same = async (label, query, test, why) => {
    const r = await ctx.attempt(() => search({ query }));
    const got = r.error ? [] : ctx.ids(r.value).sort();
    const want = all.filter(test).map((j) => j.id).sort();
    t.ok(!r.error && got.join() === want.join(), label, r.error ? r.message : `It found ${got.length} jobs, but ${want.length} fit. ${why}`);
  };
  const title = (q) => ({ match: { title: q } });
  await same('"developers" finds every developer', title('developers'), (j) => /developer/i.test(j.title), 'Singular and plural should be the same.');
  await same('"c++" finds only C++', title('c++'), (j) => j.title.includes('C++'), 'C, C++ and C# are different languages.');
  await same('"C#" finds only C#', title('C#'), (j) => j.title.includes('C#'), 'C, C++ and C# are different languages.');
  await same('"c" finds only C', title('c'), (j) => j.id === 'x-2', 'C, C++ and C# are different languages.');
  await same('"js" finds JavaScript in the title', title('js'), (j) => /javascript/i.test(j.title), 'A synonym is missing in the search.');
  await same('"kubernetes" finds K8s in the description', { match: { description: 'kubernetes team' } }, (j) => j.id === 'x-1', 'A synonym is missing in the search, or the field has no analyser of its own.');
  await same('"cafe" finds the company Café Digital', { match: { company: 'cafe' } }, (j) => j.company === 'Café Digital', 'The accent should not matter.');
  await same('"ZURICH" finds Zürich Cloud', { match: { company: 'ZURICH' } }, (j) => j.company === 'Zürich Cloud', 'Upper case and the accent should not matter.');
  const stored = await ctx.attempt(() => admin.indices.analyze({ index: 'jobs', field: 'title', text: 'JS and K8s' }));
  t.equal(stored.error ? stored.message : stored.value.tokens.length, 3, 'The synonyms are not stored', 'The analyser for storing adds words. Synonyms belong into the one for searching.');

  await same('title.suggest: "reac" finds React', { match: { 'title.suggest': 'reac' } }, (j) => /react/i.test(j.title), 'The beginnings of words should be found.');
  await same('title.suggest: "react" finds nothing that only begins with "re"', { match: { 'title.suggest': 'react' } }, (j) => /react/i.test(j.title), '"Release manager" begins with "re" as well. The search text was cut into beginnings, too.');
  await same('title.suggest: "administrator" and other long words: up to 15 letters', { match: { 'title.suggest': 'engineering' } }, (j) => /engineering/i.test(j.title), 'A word of 11 letters should still be found.');

  const counts = await ctx.attempt(() => search({ size: 0, aggs: { titles: { terms: { field: 'title.raw', size: 50 } }, companies: { terms: { field: 'company.raw', size: 50 } }, skills: { terms: { field: 'skills', size: 50 } }, countries: { terms: { field: 'country', size: 50 } }, cities: { terms: { field: 'city', size: 50 } } } }));
  const distinct = (f) => new Set(all.flatMap(f)).size;
  t.equal(
    counts.error ? counts.message : Object.values(counts.value.aggregations).map((a) => a.buckets.length),
    [distinct((j) => j.title), distinct((j) => j.company), distinct((j) => j.skills), distinct((j) => j.country), distinct((j) => j.city)],
    'title.raw, company.raw, skills, country and city can be counted as whole values',
  );
  await same('The exact country', { term: { country: 'Germany' } }, (j) => j.country === 'Germany', 'A filter compares the whole value.');
  await same('The exact id', { term: { id: 'job-007' } }, (j) => j.id === 'job-007', 'The id is an exact value.');
  await same('remote is a boolean', { term: { remote: true } }, (j) => j.remote, 'A filter with true should work.');
  await same('Salaries compare as numbers', { range: { salary_max: { gte: 100000 } } }, (j) => j.salary_max >= 100000, 'As texts, "95000" is greater than "100000".');
  await same('applicants compares as a number', { range: { applicants: { lt: 10 } } }, (j) => j.applicants < 10, 'As texts, "100" is smaller than "9".');
  await same('posted is a date', { range: { posted: { gte: '2026-03-01||/M', lt: '2026-04-01' } } }, (j) => j.posted.startsWith('2026-03'), 'A range over a month should work.');
  const unknown = await ctx.attempt(() => admin.index({ index: 'jobs', id: 'u', document: { ...jobs[0], id: 'u', salery: 1 } }));
  t.ok(unknown.error?.statusCode === 400, 'An unknown field is refused', 'A job with the field "salery" was accepted.');
}
