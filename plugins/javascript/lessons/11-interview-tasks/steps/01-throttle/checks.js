export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['throttle']);
  if (!mod) return;
  const runs = [];
  const start = now();
  const onScroll = mod.throttle((y) => runs.push([now() - start, y]), 200);
  onScroll(0);
  eq(t, runs, [[0, 0]], 'The first call runs at once', runs.length ? undefined : 'Nothing ran on the first call. Throttle runs straight away, then waits.');
  for (let y = 1; y <= 9; y++) { await advance(50); onScroll(y); }
  eq(t, runs.map((r) => r[0]), [0, 200, 400], 'Calls every 50 ms run at 0, 200 and 400 ms', runs.length > 3 ? `fn ran ${runs.length} times in 450 ms. Ignore the calls that come less than 200 ms after the last run.` : undefined);
  eq(t, runs.map((r) => r[1]), [0, 4, 8], 'Each run gets the arguments of the call that ran');
  await advance(1000);
  onScroll(99);
  eq(t, runs.length, 4, 'After a quiet time, the next call runs at once');
  const box = { name: 'list', seen: null, onResize: mod.throttle(function () { this.seen = this && this.name; }, 100) };
  box.onResize();
  eq(t, box.seen, 'list', 'It keeps `this`');
}
