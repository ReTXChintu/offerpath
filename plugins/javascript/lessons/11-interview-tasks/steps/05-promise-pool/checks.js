export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['promisePool']);
  if (!mod) return;
  let running = 0;
  let most = 0;
  let started = 0;
  const job = (value, ms, fail) => () => {
    started += 1;
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve, reject) => setTimeout(() => { running -= 1; fail ? reject(new Error(fail)) : resolve(value); }, ms));
  };
  const tasks = [job('a', 100), job('b', 50), job('c', 30), job('d', 70), job('e', 10)];
  t.ok(started === 0, 'Nothing starts before the pool calls the tasks');
  const begin = now();
  const r = await attemptAsync(() => mod.promisePool(tasks, 2));
  if (r.error) return t.fail('It resolves', `It rejected: ${describeError(r.error)}`);
  eq(t, r.value, ['a', 'b', 'c', 'd', 'e'], 'Results come back in task order');
  eq(t, most, 2, 'At most 2 tasks run at the same time', most > 2 ? `${most} tasks ran at once. Start only limit tasks, and a new one when one finishes.` : undefined);
  eq(t, now() - begin, 150, 'A new task starts as soon as one finishes (150 ms in all, not 180)', now() - begin > 150 ? `It took ${now() - begin} ms. Don't wait for a whole batch; start the next task as soon as any one finishes.` : undefined);
  eq(t, await mod.promisePool([], 3), [], 'An empty list gives []');
  running = 0; most = 0;
  const big = await mod.promisePool([job(1, 10), job(2, 10)], 10);
  eq(t, big, [1, 2], 'A limit bigger than the list works');
  const bad = await attemptAsync(() => mod.promisePool([job(1, 10), job(2, 5, 'Upload 2 failed'), job(3, 10)], 2));
  t.ok(bad.error && bad.error.message === 'Upload 2 failed', 'A failing task rejects the pool', `Expected the rejection "Upload 2 failed", got ${show(bad.error ?? bad.value)}.`);
  await settle();
}
