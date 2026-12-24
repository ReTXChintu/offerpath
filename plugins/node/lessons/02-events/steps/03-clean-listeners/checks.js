import { EventEmitter } from 'node:events';

const settle = (p) => p.then((value) => ({ value }), (error) => ({ error }));

export default async function check(ctx, t) {
  const mod = await ctx.load(['subscribe', 'waitFor']);
  if (!mod) return;
  const e = new EventEmitter();
  const got = [];
  const off = mod.subscribe(e, 'msg', (m) => got.push(m));
  e.emit('msg', 'a');
  t.ok(typeof off === 'function', 'subscribe returns a function', 'subscribe should return a function that removes the listener.');
  if (typeof off === 'function') off();
  e.emit('msg', 'b');
  t.equal(got, ['a'], 'After unsubscribing, the listener no longer runs');
  t.equal(e.listenerCount('msg'), 0, 'No listener is left after unsubscribing');

  const e1 = new EventEmitter();
  const p1 = settle(mod.waitFor(e1, 'ready', 500));
  setTimeout(() => e1.emit('ready', 'db', 'extra'), 20);
  const r1 = await ctx.timeout(p1, 3000, 'waitFor never settled.');
  t.equal(r1.value, 'db', 'It resolves with the first argument of the event');
  t.equal(e1.listenerCount('ready') + e1.listenerCount('error'), 0, 'No listener left after the event',
    'A listener is still attached after the promise resolved: that is a leak. Remove it.');

  const e2 = new EventEmitter();
  const started = Date.now();
  const r2 = await ctx.timeout(settle(mod.waitFor(e2, 'ready', 100)), 3000, 'waitFor never settled.');
  t.equal(r2.error?.message, 'Timed out waiting for "ready"', 'It rejects after the timeout with the right message');
  t.ok(Date.now() - started < 1000, 'The timeout uses ms', 'It took much longer than 100 ms to time out.');
  t.equal(e2.listenerCount('ready'), 0, 'No listener left after a timeout', 'After the timeout the ready listener is still attached. Remove it when the timer fires.');

  const e3 = new EventEmitter();
  const p3 = settle(mod.waitFor(e3, 'ready', 500));
  setTimeout(() => e3.emit('error', new Error('connection refused')), 10);
  const r3 = await ctx.timeout(p3, 3000, "waitFor never settled after an 'error' event.");
  t.equal(r3.error?.message, 'connection refused', "An 'error' event rejects the promise",
    r3.error ? undefined : "waitFor did not reject on 'error'. Listen for the error event too, or use the events module's once helper.");

  const handles = process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  const e4 = new EventEmitter();
  const p4 = mod.waitFor(e4, 'ready', 5000);
  e4.emit('ready', 1);
  await p4;
  await new Promise((r) => setImmediate(r));
  const after = process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;
  t.ok(after <= handles, 'The timer is cleared once the event fires', 'A 5 second timer is still pending after the event. Clear it, or it keeps the process alive.');
}
