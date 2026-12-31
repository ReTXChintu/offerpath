export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  const missing = await http.get('/jobs/9');
  t.status(missing, 404, 'An HttpException keeps its status');
  t.equal(missing.body, { code: 'NOT_FOUND', message: 'No such job', details: [], path: '/jobs/9' }, 'GET /jobs/9 has the shape');

  const invalid = await http.post('/jobs?draft=1').send({ title: 5, salary: 'a lot' });
  t.status(invalid, 400, 'Bad input is still a 400');
  t.equal(
    { ...invalid.body, details: invalid.body?.details?.length },
    { code: 'BAD_REQUEST', message: 'Validation failed', details: 2, path: '/jobs?draft=1' },
    'Validation problems are listed in details',
  );
  const nowhere = await http.get('/nowhere');
  t.equal([nowhere.status, nowhere.body.code, nowhere.body.path], [404, 'NOT_FOUND', '/nowhere'], 'A route that doesn’t exist has the shape too');

  const crash = await http.get('/jobs/crash');
  t.equal(
    crash.body,
    { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error', details: [], path: '/jobs/crash' },
    'A crash is a neutral 500',
  );
  t.ok(!/s3cret/.test(crash.text), 'The password in the error stays inside', 'The real error text, with the database password, went to the client.');
  t.ok(ctx.logs().some((l) => l.includes('connect failed')), 'The real error is in the log', 'Nothing was logged for the crash. Use this.logger.error with the exception.');
}
