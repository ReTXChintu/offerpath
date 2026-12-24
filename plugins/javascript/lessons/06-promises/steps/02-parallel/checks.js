export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['loadUsers']);
  if (!mod) return;
  let running = 0;
  let most = 0;
  const delays = { 1: 100, 2: 30, 3: 60 };
  const fetchUser = (id) => {
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve) => setTimeout(() => { running -= 1; resolve({ id, name: `user ${id}` }); }, delays[id] ?? 100));
  };
  const start = now();
  const r = await attemptAsync(() => mod.loadUsers([1, 2, 3], fetchUser));
  if (r.error) return t.fail('loadUsers works', `It rejected: ${describeError(r.error)}`);
  eq(t, r.value.map((u) => u.id), [1, 2, 3], 'The users come back in the order of ids', 'The order is wrong. Keep the input order, not the order the calls finish.');
  const took = now() - start;
  t.ok(took === 100, 'It takes 100 ms, not 190 ms', `It took ${took} ms. The calls ran one after another; start them all, then wait for all of them.`);
  eq(t, most, 3, 'All three calls run at the same time');
  const failing = (id) => (id === 2 ? Promise.reject(new Error('User 2 failed')) : fetchUser(id));
  const f = await attemptAsync(() => mod.loadUsers([1, 2, 3], failing));
  t.ok(f.error && f.error.message === 'User 2 failed', 'One failure rejects the whole call', f.error ? `It rejected with ${show(f.error)}.` : 'It resolved although one call failed.');
  await settle();
}
