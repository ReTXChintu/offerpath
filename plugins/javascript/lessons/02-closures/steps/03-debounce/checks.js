export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['debounce']);
  if (!mod) return;
  const calls = [];
  const search = mod.debounce((q) => calls.push([now(), q]), 300);
  const start = now();
  search('r');
  t.ok(calls.length === 0, 'Nothing runs right away', 'fn ran at once. Debounce waits until the calls stop.');
  await advance(100); search('re');
  await advance(100); search('rea');
  await advance(100); search('react');
  await advance(299);
  t.ok(calls.length === 0, 'Nothing runs while the calls keep coming', `fn already ran ${calls.length} time(s) before 300 ms of quiet. Restart the wait on every call.`);
  await advance(1);
  eq(t, calls.map((c) => c[1]), ['react'], 'One call, with the last arguments', calls.length > 1 ? `fn ran ${calls.length} times. Cancel the old timer on each new call.` : undefined);
  t.ok(calls.length === 1 && calls[0][0] - start === 600, 'It runs 300 ms after the last call', calls.length ? `It ran ${calls[0][0] - start} ms after the first call; the last call was at 300 ms, so 600 ms is expected.` : 'fn did not run.');
  search('vue');
  await advance(1000);
  eq(t, calls.map((c) => c[1]), ['react', 'vue'], 'A later burst runs again');
  const obj = { name: 'box', seen: null, save: mod.debounce(function () { this.seen = this && this.name; }, 50) };
  obj.save();
  await advance(60);
  eq(t, obj.seen, 'box', 'It keeps `this` for methods', 'Inside fn, `this` was lost. Call fn with the this of the wrapper (fn.apply).');
}
