export default async function check(ctx, t) {
  const mod = await ctx.load(['createGateway']);
  if (!mod) return;
  const seen = [];
  let fail = null;
  let ms = 5;
  const answer = (reply) => (call, callback) => {
    const entry = { path: call.getPath(), request: call.request, auth: call.metadata.get('authorization')[0], left: Number(call.getDeadline()) - ctx.clock.now(), cancelledAt: null, done: false };
    const at = ctx.clock.now();
    seen.push(entry);
    call.on('cancelled', () => entry.done || (entry.cancelledAt ??= ctx.clock.now() - at));
    setTimeout(() => {
      entry.done = true;
      if (fail) callback(fail);
      else callback(null, reply(call.request));
    }, ms);
  };
  const { port } = await ctx.rpc({
    'shop.v1.Orders': {
      GetOrder: answer(({ id }) => ({ id, customer: 'Ana', totalCents: '9007199254740993' })),
      CreateOrder: answer((r) => ({ id: 'o2', ...r })),
      DeleteEverything: answer(() => ({ id: 'gone' })),
    },
  });
  const { client } = await ctx.client('shop.v1.Orders', port);
  const handler = mod.createGateway(client);
  if (!t.ok(typeof handler === 'function', 'createGateway returns a handler')) return;
  const web = await ctx.serve(handler);
  const post = (path, body, headers = {}, method = 'POST') => ctx.ask(`${web.url}${path}`, { method, body, headers: { 'content-type': 'application/json', ...headers } });
  const done = async (r) => {
    await ctx.until(r.ended, { maxMs: 60_000 });
    return r;
  };
  const GET = '/shop.v1.Orders/GetOrder';
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors.at(-1)}` : undefined);

  const good = await done(post(GET, { id: 'o1' }));
  t.equal([good.status, good.json()], [200, { id: 'o1', customer: 'Ana', totalCents: '9007199254740993' }], 'GetOrder: 200 and the order as JSON', why());
  const made = await done(post('/shop.v1.Orders/CreateOrder', { customer: 'Ben', totalCents: '1250' }));
  t.equal([made.status, made.json()], [200, { id: 'o2', customer: 'Ben', totalCents: '1250' }], 'CreateOrder works too', why());

  const table = { 3: 400, 5: 404, 6: 409, 7: 403, 8: 429, 9: 400, 13: 500, 14: 503, 16: 401 };
  const got = {};
  let body;
  for (const code of Object.keys(table)) {
    fail = { code: Number(code), details: `no luck, ${code}` };
    const r = await done(post(GET, { id: 'o1' }));
    got[code] = r.status;
    if (code === '5') body = r.json();
  }
  fail = null;
  t.equal(body, { code: 'not_found', message: 'no luck, 5' }, 'An error has the code in lower case and the details as its message', `The body was ${ctx.show(body)}. \`error.message\` has a number in front, \`error.details\` has not.`);
  const off = Object.keys(table).filter((c) => got[c] !== table[c]);
  t.ok(!off.length, 'Each gRPC code becomes its HTTP status', `Not right: ${off.map((c) => `gRPC ${c} became ${got[c]}, it should be ${table[c]}`).join('; ')}.`);

  seen.length = 0;
  const others = [await done(post('/shop.v1.Orders/DeleteEverything', { id: 'x' })), await done(post('/shop.v1.Orders/close', {})), await done(post('/hello', {}))];
  t.ok(others.every((r) => r.status === 404 && r.json()?.code === 'unimplemented') && !seen.length, 'A method you didn’t open, a property of the client and any other path: 404 with the code unimplemented', `The answers were ${others.map((r) => r.status).join(', ')}, and gRPC was called ${seen.length} time(s). Never use a name from the address to pick a function.`);
  const get = await done(post(GET, undefined, {}, 'GET'));
  t.equal(get.status, 405, 'GET instead of POST: 405');
  const broken = await done(post(GET, '{ "id": '));
  t.equal([broken.status, broken.json()?.code, seen.length], [400, 'invalid_argument', 0], 'A body that isn’t JSON: 400, and gRPC isn’t called', why());

  await done(post(GET, { id: 'o1' }, { authorization: 'Bearer t-ana' }));
  t.equal(seen.at(-1)?.auth, 'Bearer t-ana', 'The token of the browser reaches the gRPC service');
  t.ok(seen.at(-1)?.left > 9000 && seen.at(-1).left <= 10_000, 'Without a header the time limit is 10 seconds', `The service saw a remaining time of ${seen.at(-1)?.left} ms.`);
  ms = 30_000;
  const slow = await done(post(GET, { id: 'o1' }, { 'connect-timeout-ms': '700' }));
  t.ok(slow.status === 504 && slow.json()?.code === 'deadline_exceeded' && slow.endedAt <= 800, 'connect-timeout-ms: 700, and the service is slow: 504 after 700 ms', `The answer was ${slow.status} after ${slow.endedAt} ms.`);
  const left = post(GET, { id: 'o1' });
  await ctx.advance(200);
  left.close();
  await ctx.advance(50);
  t.ok(seen.at(-1).cancelledAt !== null && seen.at(-1).cancelledAt <= 250, 'The browser leaves: the gRPC call is cancelled', 'The service worked on for somebody who had closed the tab.');
  await ctx.advance(40_000);
  t.equal(web.errors, [], 'And nothing fails afterwards', why());
}
