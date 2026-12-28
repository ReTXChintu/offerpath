export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createCache']);
  if (!mod) return;
  let time = 0;
  const calls = [];
  let fail = false;
  const db = { user1: 'Asha', user2: 'Ravi' };
  const load = (key) => {
    calls.push(key);
    return new Promise((resolve, reject) => setTimeout(() => (fail ? reject(new Error('db down')) : resolve(db[key])), 10));
  };
  const made = attempt(() => mod.createCache({ load, ttlMs: 1000, now: () => time }));
  if (made.error) return t.fail('createCache runs', `It threw: ${describeError(made.error)}`);
  const cache = made.value;

  const a = await attemptAsync(() => cache.get('user1'));
  if (a.error) return t.fail('get works', `It threw: ${describeError(a.error)}`);
  eq(t, a.value, 'Asha', 'A miss loads the value');
  await cache.get('user1');
  eq(t, calls.length, 1, 'A hit does not call load again', `load was called ${calls.length} times for two reads of a fresh key.`);

  time = 999;
  db.user1 = 'Asha K';
  eq(t, await cache.get('user1'), 'Asha', 'Before the TTL ends the cached value is used');
  time = 1000;
  eq(t, await cache.get('user1'), 'Asha K', 'After the TTL the value is loaded again', 'The entry is 1000 ms old with a TTL of 1000 ms: it has expired. Compare its age with ttlMs.');

  // Stampede: many gets for a missing key at once.
  calls.length = 0;
  const all = await attemptAsync(() => Promise.all([1, 2, 3, 4, 5].map(() => cache.get('user2'))));
  eq(t, all.value, ['Ravi', 'Ravi', 'Ravi', 'Ravi', 'Ravi'], 'Five gets at once all get the value');
  eq(t, calls.length, 1, 'Five gets at once share one load (single-flight)', `load was called ${calls.length} times. Keep the promise of the load in progress and give it to the other callers.`);

  // A failed load is not cached.
  calls.length = 0;
  fail = true;
  time = 5000;
  const bad = await attemptAsync(() => cache.get('user2'));
  t.ok(!!bad.error, 'A failed load rejects', 'The load failed, so get should reject too.');
  fail = false;
  const again = await attemptAsync(() => cache.get('user2'));
  eq(t, again.value, 'Ravi', 'After a failed load, the next get loads again', 'Remove the in-progress load when it fails, and don\'t cache anything.');
  eq(t, calls.length, 2, 'The failed load was not cached (load called twice)');

  // invalidate
  calls.length = 0;
  cache.invalidate('user2');
  await cache.get('user2');
  eq(t, calls.length, 1, 'invalidate makes the next get load again');
}
