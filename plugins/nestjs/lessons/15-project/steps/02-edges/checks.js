export default async function check(ctx, t) {
  const { AppModule, ApplicationsService } = ctx.load('AppModule', 'ApplicationsService');
  const { http, get } = await ctx.app(AppModule);
  const as = (user, method, path, body) => {
    const req = http[method](path).set('Authorization', `Bearer ${user}-token`);
    return body ? req.send(body) : req;
  };
  const acme = { company: 'Acme', role: 'Backend developer' };

  const anonymous = await http.get('/applications');
  t.status(anonymous, 401, 'Without a token: 401');
  t.equal(anonymous.body?.error?.code, 'UNAUTHORIZED', 'The 401 has the error shape', 'Expected { error: { code: "UNAUTHORIZED", message } }.');
  t.status(await as('nobody', 'get', '/applications'), 401, 'With an unknown token: 401');
  t.status(await http.get('/applications').set('Authorization', 'Basic asha-token'), 401, 'With another scheme: 401');

  const created = await as('asha', 'post', '/applications', acme);
  t.status(created, 201, 'Asha creates an application');
  t.equal(created.body, { data: { id: '1', ownerId: 'asha', ...acme, status: 'saved' } }, 'A success is { data }, and it belongs to her');
  t.equal((await as('ravi', 'get', '/applications')).body, { data: [] }, 'Ravi’s list is empty');

  const nosy = await as('ravi', 'patch', '/applications/1/status', { status: 'applied' });
  const none = await as('ravi', 'patch', '/applications/99/status', { status: 'applied' });
  t.equal([nosy.status, none.status], [404, 404], 'Somebody else’s application is a 404, like one that doesn’t exist');
  t.equal(none.body, { error: { code: 'NOT_FOUND', message: 'No application 99' } }, 'The 404 has the error shape');

  const skip = await as('asha', 'patch', '/applications/1/status', { status: 'offer' });
  t.equal(
    [skip.status, skip.body],
    [409, { error: { code: 'INVALID_MOVE', message: "Can't move from saved to offer" } }],
    'A move that skips a step is a 409 INVALID_MOVE',
  );
  t.equal((await as('asha', 'patch', '/applications/1/status', { status: 'applied' })).body?.data?.status, 'applied', 'An allowed move works');
  const bad = await as('asha', 'post', '/applications', { company: 'A' });
  t.equal([bad.status, bad.body?.error?.code], [400, 'BAD_REQUEST'], 'Bad input is a 400 BAD_REQUEST');

  get(ApplicationsService).list = () => {
    throw new Error('secret: db password');
  };
  const crash = await as('asha', 'get', '/applications');
  t.equal(
    [crash.status, crash.body],
    [500, { error: { code: 'INTERNAL_SERVER_ERROR', message: 'Internal server error' } }],
    'A crash is a neutral 500',
  );
}
