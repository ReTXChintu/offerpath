export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['mapLimit']);
  if (!mod) return;
  let running = 0;
  let most = 0;
  const upload = (file) => {
    running += 1;
    most = Math.max(most, running);
    return new Promise((resolve) => setTimeout(() => { running -= 1; resolve(`${file.name} done`); }, file.ms));
  };
  const files = [{ name: 'a', ms: 40 }, { name: 'b', ms: 10 }, { name: 'c', ms: 30 }, { name: 'd', ms: 20 }, { name: 'e', ms: 10 }, { name: 'f', ms: 50 }];
  const start = now();
  const r = await attemptAsync(() => mod.mapLimit(files, 3, upload));
  if (r.error) return t.fail('It resolves', `It rejected: ${describeError(r.error)}`);
  eq(t, r.value, ['a done', 'b done', 'c done', 'd done', 'e done', 'f done'], 'Results are in item order');
  eq(t, most, 3, 'At most 3 calls run at the same time', most > 3 ? `${most} calls ran at once.` : undefined);
  eq(t, now() - start, 80, 'A new call starts as soon as one finishes (80 ms in all)');
  eq(t, await mod.mapLimit([], 2, upload), [], 'No items gives []');
  const bad = await attemptAsync(() => mod.mapLimit([1, 2, 3], 2, (n) => (n === 2 ? Promise.reject(new Error('Item 2 failed')) : Promise.resolve(n))));
  t.ok(bad.error && bad.error.message === 'Item 2 failed', 'A failing call rejects mapLimit', `Expected the rejection "Item 2 failed", got ${show(bad.error ?? bad.value)}.`);
  await settle();
}
