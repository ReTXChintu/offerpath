export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const users = { 'token-asha': { id: 'u1', role: 'admin' }, 'token-ravi': { id: 'u2', role: 'member' } };
  const hello = (name) => (req, res) => res.json({ route: name, user: req.user?.id ?? null });
  const { http } = await ctx.serve(
    mod.createApp({
      findUser: async (token) => (Object.hasOwn(users, String(token)) ? users[token] : null),
      routes: [
        { method: 'get', path: '/health', public: true, handler: hello('health') },
        { method: 'get', path: '/reports', protected: true, handler: hello('reports') },
        { method: 'get', path: '/export', handler: hello('export') },
        { method: 'delete', path: '/users/7', role: 'admin', handler: hello('delete') },
      ],
    }),
  );
  const as = (req, token) => (token ? req.set('Authorization', token) : req);

  t.equal((await as(http.get('/reports'), 'Bearer token-ravi')).body, { route: 'reports', user: 'u2' }, 'A signed-in user gets in, and the handler sees who it is');
  t.status(await http.get('/health'), 200, 'A public route needs no token');
  t.status(await as(http.get('/health'), 'Bearer old-token'), 200, 'A public route also works with an old token');
  t.status(await http.get('/export'), 401, 'The route somebody forgot to mark is closed', 'It has no mark at all, so it must need a user.');
  const none = await http.get('/reports');
  t.status(none, 401, 'No token: 401', 'The caller is unknown, not forbidden.');
  t.ok(/^bearer/i.test(none.headers['www-authenticate'] ?? ''), 'The 401 says how to authenticate', 'The WWW-Authenticate header is missing.');
  const bad = [await as(http.get('/reports'), 'Bearer old-token'), await as(http.get('/reports'), 'Basic dG9rZW4='), await as(http.get('/reports'), 'token-ravi')];
  t.equal(bad.map((r) => r.status), [401, 401, 401], 'An unknown token, another scheme or no scheme: 401');
  t.status(await as(http.delete('/users/7'), 'Bearer token-ravi'), 403, 'A member on an admin route: 403');
  t.status(await http.delete('/users/7'), 401, 'Nobody on an admin route: 401, not 403');
  t.status(await as(http.delete('/users/7'), 'Bearer token-asha'), 200, 'An admin gets in');
}
