export default async function check(ctx, t) {
  const mod = await ctx.load(['runWithId', 'log', 'call', 'publish', 'onMessage']);
  if (!mod) return;
  const w = ctx.world();
  const lines = [];
  const write = (line) => lines.push(line);
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // The payment service: takes the id from the header.
  w.net.register('payments', (req) =>
    mod.runWithId(req.headers?.['x-request-id'], async () => {
      await pause(req.body.wait);
      mod.log(write, 'charged', { orderId: req.body.orderId });
      return { body: { seen: req.headers } };
    }),
  );
  // The email worker: takes the id from the message.
  const { channel } = await w.process();
  await channel.assertQueue('emails');
  await channel.consume('emails', mod.onMessage(async (data, msg) => {
    await pause(5);
    mod.log(write, 'email sent', { orderId: data.orderId });
    channel.ack(msg);
  }));
  const order = (requestId, orderId, wait) =>
    mod.runWithId(requestId, async () => {
      mod.log(write, 'order received', { orderId });
      await pause(wait);
      const reply = await mod.call(w.net, 'payments', { path: '/charges', headers: { accept: 'json' }, body: { orderId, wait } });
      mod.log(write, 'order done', { orderId });
      mod.publish(channel, 'emails', { orderId });
      return reply?.body?.seen;
    });

  // Three requests at the same time, each at its own speed.
  const r = await ctx.until(Promise.all([order('req-A', 'o1', 30), order('req-B', 'o2', 10), order('req-C', 'o3', 20)]));
  if (!ctx.finished(t, r, 'Three requests at the same time are answered')) return;
  await ctx.run();
  let logs;
  try {
    logs = lines.map((l) => JSON.parse(l));
  } catch {
    t.fail('Every log line is JSON', `One line is ${ctx.show(lines.find((l) => !/^\{.*\}$/.test(l)))}`);
    return;
  }
  const ids = (event) => Object.fromEntries(logs.filter((l) => l.event === event).map((l) => [l.orderId, l.requestId]).sort());
  const want = { o1: 'req-A', o2: 'req-B', o3: 'req-C' };
  t.equal(ids('order received'), want, 'The first line of each request has its own id');
  t.equal(ids('order done'), want, 'After waiting, each request still has its own id',
    `The lines say ${ctx.show(ids('order done'))}. While one request waited, another one changed the shared variable.`);
  t.equal(ids('charged'), want, 'The payment service logs the same ids (they came in the header)', `It logged ${ctx.show(ids('charged'))}. An id only crosses the network if you send it.`);
  t.equal(r.value[0], { accept: 'json', 'x-request-id': 'req-A' }, 'The other headers of a call are kept');
  t.equal(ids('email sent'), want, 'The email worker logs the same ids (they came with the message)', `It logged ${ctx.show(ids('email sent'))}.`);
  const outside = [];
  mod.log((l) => outside.push(JSON.parse(l)), 'started');
  t.equal(outside[0]?.requestId, undefined, 'Outside of a request there is no id', `The id ${ctx.show(outside[0]?.requestId)} of an old request is still there.`);
}
