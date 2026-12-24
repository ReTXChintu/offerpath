export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['processInChunks']);
  if (!mod) return;
  const seen = [];
  setTimeout(() => seen.push('timer'), 0);
  const p = mod.processInChunks([1, 2, 3, 4, 5, 6], (x) => seen.push(x), 2);
  t.ok(p && typeof p.then === 'function', 'It returns a promise', 'processInChunks should return a promise (make it async).');
  const r = await attemptAsync(() => p);
  if (r.error) return t.fail('It finishes', `It failed: ${r.error.message}`);
  const items = seen.filter((x) => x !== 'timer');
  eq(t, items, [1, 2, 3, 4, 5, 6], 'Every item is handled, in order');
  const timerAt = seen.indexOf('timer');
  t.ok(timerAt !== -1 && timerAt < seen.indexOf(5), 'The waiting timer runs before the last chunk', timerAt === -1 ? 'The timer had not run when processInChunks finished: the chunks never let a macrotask in. Awaiting a resolved promise only yields to microtasks.' : `The order was ${show(seen)}: the timer ran only after the last chunk.`);
  const two = [];
  await mod.processInChunks(['a', 'b', 'c'], (x) => two.push(x), 5);
  eq(t, two, ['a', 'b', 'c'], 'One chunk is enough when size is bigger than the list');
}
