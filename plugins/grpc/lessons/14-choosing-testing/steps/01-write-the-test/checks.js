import { EventEmitter } from 'node:events';

/** The method under test, with one fault at a time. */
const watchOrder = (fault) => ({ statuses, updates }) => ({
  WatchOrder(call) {
    const { id } = call.request;
    const now = statuses.get(id);
    if (!now) {
      if (fault === 'wrong code') return call.emit('error', { code: 2, details: 'Cannot read properties of undefined' });
      return call.emit('error', { code: 5, details: `There is no order ${id}.` });
    }
    const stop = () => updates.off(id, send);
    const send = (status) => {
      call.write({ id, status });
      if (status !== 'DELIVERED' || fault === 'no end') return;
      stop();
      call.end();
    };
    if (fault !== 'leak') call.on('cancelled', stop);
    updates.on(id, send);
    if (fault === 'no first state' && now !== 'DELIVERED') return;
    if (fault === 'delivered already' && now === 'DELIVERED') return call.write({ id, status: now });
    send(now);
  },
});

const FAULTS = {
  'no first state': 'a server that sends only the changes, and not the order as it is now',
  'no end': 'a server that never ends the stream',
  'wrong code': 'a server that answers UNKNOWN for an order that doesn’t exist',
  'delivered already': 'a server that waits for ever when the order is delivered already',
  leak: 'a server that keeps its listener after a cancel',
};

export default async function check(ctx, t) {
  const mod = await ctx.load(['tests']);
  if (!mod) return;
  const list = Object.entries(mod.tests ?? {});
  if (!t.ok(list.length > 0 && list.every(([, fn]) => typeof fn === 'function'), 'There are tests', '`tests` is an object of functions.')) return;
  /** Runs all tests against a server; the names of those that failed, with the reason. */
  async function run(fault) {
    const failed = [];
    for (const [name, test] of list) {
      const statuses = new Map();
      const updates = new EventEmitter();
      const { port } = await ctx.rpc({ 'shop.v1.Orders': watchOrder(fault)({ statuses, updates }) });
      const { client } = await ctx.client('shop.v1.Orders', port);
      const orders = {
        set: (id, status) => {
          statuses.set(id, status);
          updates.emit(id, status);
        },
        listeners: () => updates.eventNames().reduce((n, id) => n + updates.listenerCount(id), 0),
      };
      const r = await ctx.until(Promise.resolve().then(() => test({ client, orders })), { maxMs: 120_000 });
      client.close();
      if (r.stuck) failed.push(`${name}: it never finished`);
      else if (r.error) failed.push(`${name}: ${ctx.describe(r.error).split('\n')[0]}`);
      ctx.trace(`${fault ?? 'the right server'} · ${name}: ${r.stuck ? 'never finished' : r.error ? 'failed' : 'passed'}`);
    }
    return failed;
  }

  const right = await run(null);
  if (!t.ok(!right.length, 'All tests pass with the right server', `With the server as described, this failed: ${right.join('; ')}.`)) return;
  for (const [fault, what] of Object.entries(FAULTS)) {
    const failed = await run(fault);
    t.ok(failed.length > 0, `A test notices ${what}`, 'All your tests pass with this broken server.');
  }
}
