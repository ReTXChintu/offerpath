export default async function check(ctx, t) {
  const { JobsModule, JobsService } = ctx.load('JobsModule', 'JobsService', 'JobsController');
  const { http } = await ctx.app(JobsModule);
  const all = await http.get('/jobs');
  t.equal(all.body?.map?.((j) => j.title), ['Backend developer', 'Full-stack developer'], 'GET /jobs lists the jobs');
  t.equal((await http.get('/jobs/2')).body, { id: '2', title: 'Full-stack developer' }, 'GET /jobs/2 answers that job');

  const fake = { findAll: () => [{ id: '9', title: 'From the fake service' }], findOne: () => null };
  const tried = await ctx.attempt(() =>
    ctx.app(JobsModule, { quiet: true, override: (b) => b.overrideProvider(JobsService).useValue(fake) }),
  );
  if (tried.error) throw tried.error;
  const res = await tried.value.http.get('/jobs');
  t.equal(
    res.body,
    fake.findAll(),
    'The service can be replaced from outside',
    'The check gave the module a fake JobsService, but the controller still answered from its own. Does the controller still create one?',
  );
}
