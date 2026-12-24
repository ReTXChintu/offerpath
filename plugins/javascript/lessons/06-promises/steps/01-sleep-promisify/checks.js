export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['sleep', 'promisify']);
  if (!mod) return;
  const p = mod.sleep(250);
  if (!(p && typeof p.then === 'function')) {
    t.fail('sleep returns a promise', `sleep(250) returned ${show(p)}. Return a new Promise.`);
  } else {
    const start = now();
    await p;
    eq(t, now() - start, 250, 'sleep(250) resolves after 250 ms', `It resolved after ${now() - start} ms.`);
  }
  const readConfig = (name, cb) => setTimeout(() => (name === 'missing' ? cb(new Error('No such file')) : cb(null, { name, size: 3 })), 10);
  const read = mod.promisify(readConfig);
  const good = await attemptAsync(() => read('app.json'));
  eq(t, good.value, { name: 'app.json', size: 3 }, 'A promisified call resolves with the value', good.error ? `It rejected with ${show(good.error)}.` : undefined);
  const bad = await attemptAsync(() => read('missing'));
  t.ok(bad.error instanceof Error && bad.error.message === 'No such file', 'An error rejects the promise', bad.error ? `It rejected with ${show(bad.error)}.` : `It resolved with ${show(bad.value)}. When the callback gets an error, reject with it.`);
  const add = (a, b, cb) => cb(null, a + b);
  eq(t, (await attemptAsync(() => mod.promisify(add)(2, 3))).value, 5, 'It passes every argument before the callback');
}
