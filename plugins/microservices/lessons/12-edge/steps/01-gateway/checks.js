export default async function check(ctx, t) {
  const mod = await ctx.load(['createGateway']);
  if (!mod) return;
  const { net } = ctx.world();
  net.register('orders', async (req) => {
    if (req.path === '/orders/404') return { status: 404, body: { error: 'no such order' } };
    if (req.path === '/orders/crash') return { status: 500, body: { error: 'stack trace with secrets' } };
    return { status: 201, body: { path: req.path, sent: req.body } };
  });
  const handle = mod.createGateway({
    net,
    routes: { '/orders': 'orders' },
    verifyToken: async (token) => {
      if (token !== 'good-token') throw new Error('bad signature');
      return { userId: 'user-7' };
    },
  });
  const send = (path, headers = {}, method = 'GET', body) => ctx.until(handle({ method, path, body, headers: { authorization: 'Bearer good-token', ...headers } }));
  const last = () => net.calls('orders').at(-1)?.request;

  const ok = await send('/orders', { 'content-type': 'application/json' }, 'POST', { sku: 'mug' });
  if (!ctx.finished(t, ok, 'A normal request is answered')) return;
  t.equal([ok.value?.status, ok.value?.body], [201, { path: '/orders', sent: { sku: 'mug' } }], 'A signed-in request reaches the service, and the answer comes back');
  t.equal([last().method, last().headers['content-type'], last().headers['x-user-id']], ['POST', 'application/json', 'user-7'], 'The service gets the method, the other headers and the verified user');
  t.ok(!('authorization' in last().headers), 'The token itself is not passed on');

  await send('/orders/17', { 'x-user-id': 'admin', 'x-user-role': 'admin', 'x-request-id': 'my-own-id' });
  t.equal([last().headers['x-user-id'], last().headers['x-user-role']], ['user-7', undefined], 'A client that sends x-user-id: admin is still user-7',
    `The service saw the user ${ctx.show(last().headers['x-user-id'])} with the role ${ctx.show(last().headers['x-user-role'])}. Anybody can become an admin this way.`);
  const id = last().headers['x-request-id'];
  await send('/orders/18');
  t.ok(typeof id === 'string' && id !== 'my-own-id' && last().headers['x-request-id'] !== id, 'Each request gets its own new x-request-id', `The ids were ${ctx.show(id)} and ${ctx.show(last().headers['x-request-id'])}.`);

  const before = net.calls('orders').length;
  const status = async (promise) => { const r = await promise; return r.error ? `it threw: ${r.error.message}` : r.value?.status; };
  t.equal([await status(send('/orders', { authorization: undefined })), await status(send('/orders', { authorization: 'Bearer stolen' }))], [401, 401], 'No token, or a bad one: 401');
  t.equal([await status(send('/payments')), await status(send('/orders-export'))], [404, 404], 'No route: 404, also for /orders-export');
  t.equal(net.calls('orders').length, before, 'None of those reached a service');

  const missing = await send('/orders/404');
  t.equal(missing.value, { status: 404, body: { error: 'no such order' } }, "The service's own 404 is passed on", missing.error ? `It threw: ${ctx.describe(missing.error)}` : undefined);
  const crash = await send('/orders/crash');
  net.down('orders');
  const down = await send('/orders');
  const bad = { status: 502, body: { error: 'bad gateway' } };
  t.equal([crash.value, down.value], [bad, bad], 'The service crashes or is down: 502, without its inner details');
}
