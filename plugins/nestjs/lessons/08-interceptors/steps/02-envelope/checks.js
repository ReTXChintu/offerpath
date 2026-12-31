export default async function check(ctx, t) {
  const { AppModule } = ctx.load('AppModule');
  const { http } = await ctx.app(AppModule);
  const list = await http.get('/jobs').set('x-request-id', 'req-7');
  t.equal(list.body, { data: [{ id: 1, title: 'Backend developer' }], requestId: 'req-7' }, 'GET /jobs is wrapped, with its request id');
  t.equal((await http.get('/jobs')).body?.requestId, null, 'Without the header the id is null');
  const gone = await http.delete('/jobs/1').set('x-request-id', 'req-8');
  t.equal(gone.body, { data: null, requestId: 'req-8' }, 'A handler that returns nothing gives data: null');
  const missing = await http.get('/jobs/missing');
  t.equal(
    missing.body,
    { message: 'No such job', error: 'Not Found', statusCode: 404 },
    'An error keeps Nest’s own shape',
  );
}
