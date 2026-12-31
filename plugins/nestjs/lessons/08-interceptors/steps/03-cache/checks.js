export default async function check(ctx, t) {
  const { AppModule, calls, ttlMs } = ctx.load('AppModule', 'calls', 'ttlMs');
  const { http } = await ctx.app(AppModule);
  const list = async (user, query = '') => (await http.get(`/saved-jobs${query}`).set('x-user', user)).body;

  t.equal(await list('asha'), { user: 'asha', sort: 'date' }, 'The first request gets the handler’s answer');
  t.equal(await list('asha'), { user: 'asha', sort: 'date' }, 'The second one gets the same answer');
  t.equal(calls.list, 1, 'The handler ran only once for both');
  t.equal(await list('asha', '?sort=salary'), { user: 'asha', sort: 'salary' }, 'Another query string is another entry');
  t.equal(
    await list('ravi'),
    { user: 'ravi', sort: 'date' },
    'Another user never sees the first one’s answer',
    'Ravi got the answer that was stored for Asha. The key needs the user.',
  );
  await http.post('/saved-jobs').set('x-user', 'asha');
  await http.post('/saved-jobs').set('x-user', 'asha');
  t.equal(calls.create, 2, 'A POST always runs');
  await http.get('/saved-jobs/broken').set('x-user', 'asha');
  t.status(await http.get('/saved-jobs/broken').set('x-user', 'asha'), 503, 'An error is not turned into a success');
  t.equal(calls.broken, 2, 'An error is not cached');
  await ctx.sleep(ttlMs + 60);
  const before = calls.list;
  await list('asha');
  t.equal(calls.list, before + 1, 'After ttlMs the handler runs again');
}
