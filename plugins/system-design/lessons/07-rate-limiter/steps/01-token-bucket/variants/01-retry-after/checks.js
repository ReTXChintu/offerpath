export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createTokenBucket']);
  if (!mod) return;
  let time = 0;
  const made = attempt(() => mod.createTokenBucket({ capacity: 2, refillPerSecond: 4, now: () => time }));
  if (made.error) return t.fail('createTokenBucket runs', `It threw: ${describeError(made.error)}`);
  const b = made.value;
  eq(t, [b.tryRemove(), b.tryRemove()], [{ allowed: true, retryAfterMs: 0 }, { allowed: true, retryAfterMs: 0 }], 'A burst of 2 is allowed');
  eq(t, b.tryRemove(), { allowed: false, retryAfterMs: 250 }, 'Empty at 4 tokens a second: come back in 250 ms', 'One token takes 1000 ÷ 4 = 250 ms to drip in.');
  time = 100;
  eq(t, b.tryRemove(), { allowed: false, retryAfterMs: 150 }, 'After 100 ms, 150 ms are left', 'Count the fraction of a token that already dripped in.');
  time = 250;
  eq(t, b.tryRemove(), { allowed: true, retryAfterMs: 0 }, 'At 250 ms one token is back');
  eq(t, b.tryRemove(2), { allowed: false, retryAfterMs: 500 }, 'A cost of 2 with 0 tokens: 500 ms');
  time = 10_000;
  eq(t, [b.tryRemove(), b.tryRemove(), b.tryRemove().allowed], [{ allowed: true, retryAfterMs: 0 }, { allowed: true, retryAfterMs: 0 }, false], 'Still capped at capacity after a long wait');
  time = 10_001;
  eq(t, b.tryRemove().retryAfterMs, 249, 'retryAfterMs is rounded up to whole ms', 'After 1 ms at 4 tokens a second, 0.996 of a token is missing: 249 ms after rounding up.');
}
