export default async function check(ctx, t) {
  const { AppModule, JobsService, configure } = ctx.load('AppModule', 'JobsService', 'configure');
  const { http, get } = await ctx.app(AppModule, { setup: configure });
  const post = (body) => http.post('/jobs').send(body);
  const good = { title: 'Backend developer', level: 'mid', salary: 1200000 };
  t.status(await post(good), 201, 'A good job is saved');
  t.status(await post({ title: 'QA engineer', level: 'junior' }), 201, 'salary may be missing');
  const saved = get(JobsService).saved;
  const before = saved.length;
  t.status(await post({ title: 'QA', level: 'mid' }), 400, 'A title of 2 characters is refused');
  t.status(await post({ title: 42, level: 'mid' }), 400, 'A title that is a number is refused');
  t.status(await post({ title: 'Backend developer', level: 'wizard' }), 400, 'An unknown level is refused');
  t.status(await post({ title: 'Backend developer', level: 'mid', salary: 10.5 }), 400, 'A salary of 10.5 is refused');
  t.status(await post({ title: 'Backend developer', level: 'mid', salary: -1 }), 400, 'A negative salary is refused');
  const extra = await post({ ...good, isAdmin: true });
  t.status(extra, 400, 'An unknown property is refused', 'isAdmin has no rule in the DTO, so it should be refused, not saved or dropped.');
  t.equal(saved.length, before, 'Nothing refused was saved');
}
