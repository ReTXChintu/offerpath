export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['backoffDelay']);
  if (!mod) return;
  const half = () => 0.5;
  const r = attempt(() => [1, 2, 3, 4].map((a) => mod.backoffDelay(a, { random: half })));
  if (r.error) return t.fail('backoffDelay runs', `It threw: ${describeError(r.error)}`);
  eq(t, r.value, [500, 1000, 2000, 4000], 'With random 0.5: 500, 1000, 2000, 4000 ms for attempts 1 to 4', r.value[0] === 500 ? undefined : 'The first retry uses the base itself (2 to the power 0), and the jitter multiplies the backoff by random().');
  eq(t, mod.backoffDelay(10, { random: half }), 15000, 'Attempt 10 is capped: half of 30,000 is 15,000', 'Without a cap, attempt 10 waits 512 s. Cap the backoff at capMs before the jitter.');
  eq(t, mod.backoffDelay(200, { random: half }), 15000, 'A huge attempt number is still capped');
  eq(t, mod.backoffDelay(1, { random: () => 0 }), 0, 'random 0 gives 0 ms (full jitter starts at zero)');
  eq(t, mod.backoffDelay(3, { random: () => 0.999 }), 3996, 'The delay is rounded down to whole ms');
  eq(t, mod.backoffDelay(2, { baseMs: 100, capMs: 1000, random: () => 1 }), 200, 'baseMs and capMs are used');
  const spread = new Set(Array.from({ length: 50 }, () => mod.backoffDelay(5)));
  t.ok(spread.size > 10, 'By default the delays are spread out (Math.random)', 'Fifty jobs failing together should not all wait the same time. Use random.');
}
