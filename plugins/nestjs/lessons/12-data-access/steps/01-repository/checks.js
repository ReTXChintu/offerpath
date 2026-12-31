export default async function check(ctx, t) {
  const { JobsModule, JobsService, JobsRepository, SqlJobsRepository } = ctx.load(
    'JobsModule', 'JobsService', 'JobsRepository', 'SqlJobsRepository',
  );
  const { http, get } = await ctx.app(JobsModule);
  t.equal(
    (await http.get('/jobs/open')).body,
    [
      { id: 3, title: 'Backend developer', company: 'Globex', open: true },
      { id: 1, title: 'Tech lead', company: 'Acme', open: true },
    ],
    'GET /jobs/open answers as before',
  );
  const bound = await ctx.attempt(() => get(JobsRepository));
  t.ok(bound.value instanceof SqlJobsRepository, 'The module binds JobsRepository to SqlJobsRepository', 'Ask Nest for JobsRepository and it should give a SqlJobsRepository.');
  if (bound.value?.findAll)
    t.equal(
      (await bound.value.findAll()).find((j) => j.id === 2),
      { id: 2, title: 'QA engineer', company: 'Globex', open: false },
      'The repository maps a closed job too',
    );

  const inMemory = {
    findAll: async () => [
      { id: 7, title: 'Zookeeper', company: 'Zoo', open: true },
      { id: 8, title: 'Actor', company: 'Stage', open: true },
      { id: 9, title: 'Baker', company: 'Bread', open: false },
    ],
  };
  const alone = await ctx.attempt(() =>
    ctx.testing({ providers: [JobsService, { provide: JobsRepository, useValue: inMemory }] }),
  );
  if (alone.error)
    return t.fail('JobsService works without a database', `The check gave it only a JobsRepository. ${alone.error.message}`);
  t.equal(
    (await alone.value.get(JobsService).openJobs()).map((j) => j.id),
    [8, 7],
    'JobsService works without a database, and keeps its rule',
  );
}
