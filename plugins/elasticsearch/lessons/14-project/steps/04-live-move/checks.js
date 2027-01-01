export default async function check(ctx, t) {
  const { moveJobs } = await ctx.load(['moveJobs']);
  const { admin, wire, data } = ctx;
  const jobs = data.jobs(120);
  await ctx.create('jobs-v1', { ...data.jobsIndex, aliases: { jobs: {} } });
  await ctx.call('The old index is filled', () => admin.bulk({ refresh: true, operations: jobs.flatMap((j) => [{ index: { _index: 'jobs-v1', _id: j.id, version: 1, version_type: 'external' } }, j]) }));

  // The application: it knows the alias, and its rows have versions.
  const rows = new Map(jobs.map((j) => [j.id, { version: 1, job: j }]));
  const save = async (id, change) => {
    const row = rows.get(id) ?? { version: 0, job: { ...jobs[0], id } };
    const next = { version: row.version + 1, job: { ...row.job, ...change, updated: new Date().toISOString() } };
    rows.set(id, next);
    await admin.index({ index: 'jobs', id, document: next.job, version: next.version, version_type: 'external' });
  };
  const seen = [];
  wire.on(() => true, {
    async after() {
      const r = await ctx.attempt(() => admin.count({ index: 'jobs' }));
      seen.push(r.error ? r.message : r.value.count);
    },
  });
  // While the first copy runs, and up to the switch, changes go to the old index…
  wire.on(/_reindex$/, { after: async () => {
    await save('job-001', { applicants: 501 });
    await save('new-1', { title: 'Created during the copy' });
  } }, 1);
  const switching = (r) => r.method !== 'GET' && r.method !== 'HEAD' && /_alias/.test(r.path);
  wire.on(switching, {
    before: () => save('job-002', { applicants: 502 }),
    // … and right after it, to the new one.
    after: async () => {
      await save('job-001', { applicants: 999 });
      await save('new-2', { title: 'Created after the switch' });
    },
  }, 1);

  const definition = { ...data.jobsIndex, mappings: { ...data.jobsIndex.mappings, properties: { ...data.jobsIndex.mappings.properties, city: { type: 'text', fields: { raw: { type: 'keyword' } } } } } };
  const old = await ctx.call('moveJobs runs', () => moveJobs(ctx.client, { target: 'jobs-v2', definition }));
  await admin.indices.refresh({ index: 'jobs-v2' });
  t.equal(Object.keys(await admin.indices.getAlias({ index: '*', name: 'jobs' })), ['jobs-v2'], 'The alias points to the new index');
  t.equal(old, 'jobs-v1', 'It returns the name of the old one');
  const gap = seen.find((n) => typeof n !== 'number' || n < jobs.length);
  t.ok(gap === undefined, 'The search works at every moment', `After one of the requests, a visitor saw: ${typeof gap === 'number' ? `${gap} jobs instead of ${jobs.length}` : gap}`);

  const now = async (id) => (await ctx.attempt(() => admin.get({ index: 'jobs-v2', id }))).value?._source;
  t.ok((await now('new-1')) !== undefined, 'A job created during the copy is there', 'It was written to the old index while the copy ran, and never arrived.');
  t.equal((await now('job-002'))?.applicants, 502, 'A change from just before the switch is there', `job-002 has ${(await now('job-002'))?.applicants} applicants instead of 502. It was changed a moment before the alias moved.`);
  t.equal((await now('job-001'))?.applicants, 999, 'A change from after the switch is not undone', `job-001 has ${(await now('job-001'))?.applicants} applicants instead of 999. It was changed twice: during the copy, and again in the new index.`);
  t.ok((await now('new-2')) !== undefined, 'A job created after the switch is there');
  const res = await admin.search({ index: 'jobs-v2', size: 1000 });
  const wrong = res.hits.hits.filter((h) => rows.get(h._id)?.job.updated !== h._source.updated).map((h) => h._id);
  t.ok(res.hits.hits.length === rows.size && !wrong.length, `All ${rows.size} jobs are in their newest version`, `There are ${res.hits.hits.length} jobs; not in the newest version: ${wrong.join(', ') || 'none'}.`);
  const city = await ctx.attempt(() => admin.count({ index: 'jobs', query: { match: { city: jobs[0].city.toLowerCase() } } }));
  t.ok(city.value?.count > 0, 'The new definition is used', 'In the new index, a city should be found in lower case, too.');
}
