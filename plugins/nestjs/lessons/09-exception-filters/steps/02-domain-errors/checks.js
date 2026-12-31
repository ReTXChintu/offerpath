export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  const apply = (id) => http.post(`/jobs/${id}/apply`);
  t.status(await apply('1'), 201, 'Applying works');
  const missing = await apply('99');
  t.status(missing, 404, 'JobNotFoundError is a 404');
  t.equal(missing.body, { message: 'There is no job 99' }, 'The body is the error’s message');
  t.status(await apply('1'), 409, 'AlreadyAppliedError is a 409');
  t.status(await apply('closed'), 422, 'Any other DomainError is a 422');
  const crash = await apply('crash');
  t.status(crash, 500, 'A crash is not a domain error', 'A TypeError in the service is a bug, not a rule of the business. The filter should not take it.');
  t.ok(!/undefined/.test(crash.text), 'and shows nothing of its text');
}
