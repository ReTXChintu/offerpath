import { readFile } from 'node:fs';

/** Runs `body(log)` inside an fs.readFile callback and resolves with the order of the logs. */
function insideIo(body, expected) {
  return new Promise((resolve) => {
    const seen = [];
    const log = (name) => {
      seen.push(name);
      if (seen.length === expected) resolve(seen);
    };
    readFile(import.meta.filename, () => body(log));
  });
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['runSoon']);
  if (!mod) return;
  const order = await ctx.timeout(
    insideIo((log) => {
      setTimeout(() => log('timer'), 0);
      mod.runSoon(() => log('soon'));
      Promise.resolve().then(() => log('promise'));
    }, 3),
    3000,
    'runSoon never called the function.',
  );
  t.equal(order.indexOf('promise') < order.indexOf('soon'), true, 'It runs after the promise callbacks',
    `Your function ran before the promise callback (order: ${order.join(', ')}). nextTick and microtasks run too early; you need the check phase.`);
  t.equal(order, ['promise', 'soon', 'timer'], 'Order inside an I/O callback: promise, soon, timer',
    order.indexOf('timer') < order.indexOf('soon') ? 'The zero timer ran first: a timer waits for the next loop turn. Run it in the check phase instead.' : undefined);
  const twice = await ctx.timeout(
    insideIo((log) => {
      mod.runSoon(() => log('first'));
      mod.runSoon(() => log('second'));
    }, 2),
    3000,
    'runSoon never called the function.',
  );
  t.equal(twice, ['first', 'second'], 'Two calls run in the order they were made');
}
