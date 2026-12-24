export default async function check(ctx, t) {
  const mod = await ctx.load(['Connection']);
  if (!mod) return;
  const order = [];
  // Like real app code, this runs inside a callback (here: setImmediate), not inside a promise callback.
  await new Promise((done) => setImmediate(() => {
    const c = new mod.Connection();
    c.on('ready', () => order.push('ready'));
    Promise.resolve().then(() => order.push('promise'));
    setTimeout(() => order.push('timer'), 0);
    setTimeout(done, 20);
  }));
  t.ok(order.includes('ready'), "A listener added right after new hears 'ready'",
    "The listener never ran: 'ready' was emitted inside the constructor, before the listener existed.");
  t.equal(order.filter((x) => x === 'ready').length <= 1, true, "'ready' fires once");
  t.equal(order, ['ready', 'promise', 'timer'], "'ready' comes before the caller's promise callbacks and timers",
    order.indexOf('ready') > order.indexOf('promise') && order.includes('ready') ? 'It fired, but too late: a timer or setImmediate waits for the event loop. Use the queue that runs right after the current code.' : undefined);
}
